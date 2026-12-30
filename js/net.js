/* ==========================================================================
   js/net.js — Chang Royale Zero-Backend Online 1v1 Multiplayer Engine
   Combines parallel Trystero 0.27 WebRTC relays (Nostr + MQTT + Torrent with
   Google & Cloudflare STUN) and BroadcastChannel for instant same-browser
   multi-tab play & deterministic Playwright E2E multiplayer testing.
   ========================================================================== */

const APP_ID = 'landrcy.github.io/chang-royale';
const QUICKMATCH_CHANNEL = 'cr-quickmatch-v2';
const MAX_SEEN_MSGS = 400;
const HEARTBEAT_MS = 1500;
const DISCONNECT_TIMEOUT_MS = 15000;
const HANDSHAKE_TIMEOUT_MS = 20000;
const LOBBY_ANNOUNCE_MS = 1200;
const SNAPSHOT_MIN_INTERVAL_MS = 45; // ~20Hz authoritative host snapshots
const PLAY_RETRY_INTERVAL_MS = 250;
const PLAY_MAX_ATTEMPTS = 5;

const RTC_CONFIG = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

const STRATEGIES = [
  {
    id: 'nostr',
    urls: [
      'https://esm.sh/@trystero-p2p/nostr@0.27.0',
      'https://cdn.jsdelivr.net/npm/@trystero-p2p/nostr@0.27.0/+esm',
    ],
  },
  {
    id: 'mqtt',
    urls: [
      'https://esm.sh/@trystero-p2p/mqtt@0.27.0',
      'https://cdn.jsdelivr.net/npm/@trystero-p2p/mqtt@0.27.0/+esm',
    ],
  },
  {
    id: 'torrent',
    urls: [
      'https://esm.sh/@trystero-p2p/torrent@0.27.0',
      'https://cdn.jsdelivr.net/npm/@trystero-p2p/torrent@0.27.0/+esm',
    ],
  },
];

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const modCache = new Map();

function loadStrategy(strat) {
  if (modCache.has(strat.id)) return modCache.get(strat.id);
  const promise = (async () => {
    for (const url of strat.urls) {
      try {
        const mod = await import(/* @vite-ignore */ url);
        if (mod && typeof mod.joinRoom === 'function') return mod;
      } catch (_) {
        // Relay CDN unreachable or blocked — fall through silently
      }
    }
    return null;
  })();
  // Never allow an unhandled rejection on cached promise
  promise.catch(() => {});
  modCache.set(strat.id, promise);
  return promise;
}

export function sanitizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function generateRoomCode() {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return out;
}

function makePeerId() {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `cr_${Date.now().toString(36)}_${rnd}`;
}

function makeId(prefix = 'm') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function resolveArenaIndex(trophies) {
  try {
    if (
      typeof globalThis !== 'undefined' &&
      globalThis.CRData &&
      typeof globalThis.CRData.getArenaForTrophies === 'function'
    ) {
      const arena = globalThis.CRData.getArenaForTrophies(trophies);
      if (arena && Number.isFinite(arena.index)) return arena.index;
    }
  } catch (_) {}
  if (trophies >= 700) return 3;
  if (trophies >= 300) return 2;
  return 1;
}

function normalizeProfile(profile = {}) {
  const rawName = String(profile?.name ?? 'Challenger').trim().slice(0, 18);
  const name = rawName || 'Challenger';
  const rawTrophies = Number(profile?.trophies);
  const trophies = Number.isFinite(rawTrophies) ? Math.max(0, Math.floor(rawTrophies)) : 0;
  const deck =
    Array.isArray(profile?.deck) && profile.deck.length > 0
      ? profile.deck.slice(0, 8).map(String)
      : ['knight', 'archers', 'runner', 'chang_cannon', 'ink_stamp', 'fireball', 'valkyrie', 'minions'];
  const mode = typeof profile?.mode === 'string' && profile.mode ? profile.mode : 'standard';
  const rawArena = Number(profile?.arenaIndex);
  const arenaIndex = Number.isFinite(rawArena) && rawArena >= 1 ? Math.floor(rawArena) : resolveArenaIndex(trophies);
  return { name, trophies, deck, mode, arenaIndex };
}

function safeCall(fn, ...args) {
  if (typeof fn !== 'function') return;
  try {
    fn(...args);
  } catch (err) {
    try {
      console.warn('[ChangRoyaleNet] Callback error:', err);
    } catch (_) {}
  }
}

export class ChangRoyaleNet {
  constructor() {
    this.selfId = makePeerId();
    this.roomCode = '';
    this.role = 'offline'; // 'offline' | 'host' | 'guest'
    this.state = 'idle'; // 'idle' | 'searching' | 'waiting' | 'connected' | 'playing'
    this.opponent = null; // { id, name, trophies, deck } | null
    this.pingMs = 0;
    this.connectedRelays = 0;

    // Public callbacks
    this.onStatusChange = null;
    this.onMatchStart = null;
    this.onGuestPlay = null;
    this.onHostSnapshot = null;
    this.onEmote = null;
    this.onRematchRequest = null;
    this.onDisconnect = null;

    // Internal transport state
    this._nonce = 0;
    this._channelKey = '';
    this._bc = null;
    this._transports = [];
    this._rtcPeerRoutes = new Map(); // logicalId -> Map<stratId, { transport, rtcId }>
    this._seenMsgIds = new Set();

    // Session & handshake state
    this._profile = normalizeProfile();
    this._intent = 'none'; // 'none' | 'host' | 'join' | 'quickmatch'
    this._matchId = '';
    this._startedMatchId = '';
    this._pendingWelcome = null;
    this._disconnectedFired = false;

    // Quick-match pairing state
    this._pairing = false;
    this._pairingTarget = '';
    this._pairingCode = '';

    // Reliability & sequencing state
    this._lastPeerActivityAt = 0;
    this._snapSeq = 0;
    this._lastSnapSentAt = 0;
    this._lastRecvSnapSeq = 0;
    this._playSeq = 0;
    this._seenPlaySeqs = new Set();
    this._pendingPlays = new Map(); // seq -> { payload, sentAt, attempts }

    // Rematch coordination
    this._localRematchWanted = false;
    this._remoteRematchWanted = false;

    // Timers
    this._heartbeatTimer = null;
    this._helloTimer = null;
    this._welcomeTimer = null;
    this._lobbyTimer = null;
    this._pairRetryTimer = null;
    this._pairTimeoutTimer = null;
    this._pairSwitchTimer = null;
    this._playRetryTimer = null;

    // Notify peer immediately if tab closes or navigates away
    this._onUnload = () => {
      if (this._channelKey) {
        try {
          this._send('bye', { id: this.selfId }, this.opponent?.id || null);
        } catch (_) {}
      }
    };
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('beforeunload', this._onUnload);
      window.addEventListener('pagehide', this._onUnload);
    }
  }

  getInviteUrl() {
    if (typeof window === 'undefined' || !window.location) {
      return this.roomCode ? `?room=${this.roomCode}` : '';
    }
    try {
      const u = new URL(window.location.href);
      u.search = '';
      u.hash = '';
      if (this.roomCode) u.searchParams.set('room', this.roomCode);
      return u.toString();
    } catch (_) {
      return this.roomCode ? `?room=${this.roomCode}` : '';
    }
  }

  createPrivateRoom(profile = {}) {
    this._teardown(true);
    this._profile = normalizeProfile(profile);
    this.roomCode = generateRoomCode();
    this.role = 'host';
    this.state = 'waiting';
    this._intent = 'host';
    this._disconnectedFired = false;

    this._openChannel(`cr-room-${this.roomCode}`);
    this._emitStatus('Waiting for opponent…');

    // Periodically announce host presence in case guest joined slightly earlier
    this._send('host_ready', { profile: this._profile });
    this._helloTimer = setInterval(() => {
      if (this.state !== 'waiting' || this.role !== 'host') {
        this._clearTimer('_helloTimer');
        return;
      }
      this._send('host_ready', { profile: this._profile });
    }, 1500);

    return this.roomCode;
  }

  joinPrivateRoom(code, profile = {}) {
    const clean = sanitizeRoomCode(code);
    if (!clean) {
      this._emitStatus('Invalid room code');
      return '';
    }

    this._teardown(true);
    this._profile = normalizeProfile(profile);
    this.roomCode = clean;
    this.role = 'guest';
    this.state = 'waiting';
    this._intent = 'join';
    this._disconnectedFired = false;

    this._openChannel(`cr-room-${this.roomCode}`);
    this._emitStatus('Joining room…');

    const announceJoin = () => {
      if (this.state !== 'waiting' || this.role !== 'guest') return;
      this._send('hello', { profile: this._profile, intent: 'join' });
    };

    announceJoin();
    this._helloTimer = setInterval(() => {
      if (this.state !== 'waiting' || this.role !== 'guest') {
        this._clearTimer('_helloTimer');
        return;
      }
      announceJoin();
    }, 1000);

    return this.roomCode;
  }

  startQuickMatch(profile = {}) {
    this._teardown(true);
    this._profile = normalizeProfile(profile);
    this.roomCode = '';
    this.role = 'offline';
    this.state = 'searching';
    this._intent = 'quickmatch';
    this._pairing = false;
    this._pairingTarget = '';
    this._pairingCode = '';
    this._disconnectedFired = false;

    this._openChannel(QUICKMATCH_CHANNEL);
    this._emitStatus('Searching for opponent…');

    const announceLobby = () => {
      if (this.state !== 'searching' || this._pairing) return;
      this._send('hello_lobby', {
        profile: this._profile,
        mode: this._profile.mode,
        ts: Date.now(),
      });
    };

    announceLobby();
    this._lobbyTimer = setInterval(() => {
      if (this.state !== 'searching') {
        this._clearTimer('_lobbyTimer');
        return;
      }
      announceLobby();
    }, LOBBY_ANNOUNCE_MS);
  }

  sendPlay(handIndex, gx, gy) {
    if (this.state !== 'playing' || !this.opponent) return;
    const seq = ++this._playSeq;
    const payload = {
      matchId: this._matchId,
      seq,
      handIndex: Number(handIndex),
      gx: Number(gx),
      gy: Number(gy),
    };
    this._pendingPlays.set(seq, {
      payload,
      sentAt: Date.now(),
      attempts: 1,
    });
    this._send('play', payload, this.opponent.id);
    this._ensurePlayRetryLoop();
  }

  sendSnapshot(snapshot) {
    if (this.state !== 'playing' || this.role !== 'host' || !this.opponent) return;
    if (!snapshot) return;

    const now = Date.now();
    const isTerminal = Boolean(snapshot.ended || snapshot.winner || snapshot.phase === 'ended');
    if (!isTerminal && now - this._lastSnapSentAt < SNAPSHOT_MIN_INTERVAL_MS) {
      return;
    }

    this._lastSnapSentAt = now;
    const seq = ++this._snapSeq;
    this._send('snap', { matchId: this._matchId, seq, snap: snapshot }, this.opponent.id);
  }

  sendEmote(emoteId) {
    if ((this.state !== 'playing' && this.state !== 'connected') || !this.opponent) return;
    this._send('emote', { emoteId: String(emoteId ?? '') }, this.opponent.id);
  }

  sendRematch(updatedProfile = null) {
    if (!this.opponent || (this.state !== 'playing' && this.state !== 'connected')) return;
    if (updatedProfile) {
      this._profile = normalizeProfile(updatedProfile);
    }
    this._localRematchWanted = true;
    this._send('rematch_req', { profile: this._profile }, this.opponent.id);

    if (this._localRematchWanted && this._remoteRematchWanted && this.role === 'host') {
      this._beginHostMatchHandshake(this.opponent.id, this.opponent);
    }
  }

  leave() {
    this._teardown(true);
    this._emitStatus('Offline');
  }

  // --------------------------------------------------------------------------
  // Internal Channel Management (BroadcastChannel + Parallel Trystero Relays)
  // --------------------------------------------------------------------------

  _openChannel(channelKey) {
    this._closeChannelOnly();
    const myNonce = ++this._nonce;
    this._channelKey = channelKey;
    this.connectedRelays = 0;

    // 1. Local BroadcastChannel for instant same-browser multi-tab & E2E testing
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel(`cr-bc-${channelKey}`);
        bc.onmessage = (ev) => {
          if (myNonce !== this._nonce) return;
          const env = ev && ev.data;
          if (!env || env.from === this.selfId) return;
          if (env.to && env.to !== this.selfId) return;
          this._handleEnvelope(env);
        };
        this._bc = bc;
      } catch (_) {
        this._bc = null;
      }
    }

    // 2. Parallel decentralized WebRTC relays (Nostr + MQTT + Torrent)
    for (const strat of STRATEGIES) {
      void (async () => {
        try {
          const mod = await loadStrategy(strat);
          if (!mod || myNonce !== this._nonce) return;

          const room = mod.joinRoom(
            { appId: APP_ID, rtcConfig: RTC_CONFIG },
            channelKey
          );
          const action = room.makeAction('crmsg');
          let sendRaw;
          let onRaw;
          if (Array.isArray(action)) {
            [sendRaw, onRaw] = action;
          } else if (action && typeof action.send === 'function' && typeof action.onMessage === 'function') {
            sendRaw = (env, rtcId) =>
              rtcId !== undefined ? action.send(env, { target: rtcId }) : action.send(env);
            onRaw = (cb) =>
              action.onMessage((env, meta) =>
                cb(env, typeof meta === 'string' ? meta : meta && meta.peerId)
              );
          } else {
            try { room.leave(); } catch (_) {}
            return;
          }

          const entry = {
            id: strat.id,
            room,
            sendRaw,
            peers: new Set(),
          };
          this._transports.push(entry);
          this.connectedRelays++;
          this._emitStatus();

          room.onPeerJoin((info) => {
            if (myNonce !== this._nonce) return;
            const rtcId = typeof info === 'string' ? info : info && info.peerId;
            if (!rtcId) return;
            entry.peers.add(rtcId);
            this._onRtcPeerJoin(entry, rtcId);
          });

          room.onPeerLeave((info) => {
            if (myNonce !== this._nonce) return;
            const rtcId = typeof info === 'string' ? info : info && info.peerId;
            if (!rtcId) return;
            entry.peers.delete(rtcId);
            this._onRtcPeerLeave(entry, rtcId);
          });

          onRaw((env, rtcId) => {
            if (myNonce !== this._nonce) return;
            if (!env || env.from === this.selfId) return;
            if (env.from && rtcId) {
              let routes = this._rtcPeerRoutes.get(env.from);
              if (!routes) {
                routes = new Map();
                this._rtcPeerRoutes.set(env.from, routes);
              }
              routes.set(entry.id, { transport: entry, rtcId });
            }
            if (env.to && env.to !== this.selfId) return;
            this._handleEnvelope(env);
          });
        } catch (_) {
          // Ignore individual relay failures — other relays & BroadcastChannel stay live
        }
      })();
    }
  }

  _closeChannelOnly() {
    this._nonce++;
    this._channelKey = '';
    if (this._bc) {
      try {
        this._bc.close();
      } catch (_) {}
      this._bc = null;
    }
    for (const t of this._transports) {
      try {
        t.room.leave();
      } catch (_) {}
    }
    this._transports = [];
    this._rtcPeerRoutes.clear();
    this.connectedRelays = 0;
  }

  _clearTimer(key) {
    if (this[key] != null) {
      clearInterval(this[key]);
      clearTimeout(this[key]);
      this[key] = null;
    }
  }

  _clearAllTimers() {
    this._clearTimer('_heartbeatTimer');
    this._clearTimer('_helloTimer');
    this._clearTimer('_welcomeTimer');
    this._clearTimer('_lobbyTimer');
    this._clearTimer('_pairRetryTimer');
    this._clearTimer('_pairTimeoutTimer');
    this._clearTimer('_pairSwitchTimer');
    this._clearTimer('_playRetryTimer');
  }

  _resetMatchCounters() {
    this._snapSeq = 0;
    this._lastSnapSentAt = 0;
    this._lastRecvSnapSeq = 0;
    this._playSeq = 0;
    this._seenPlaySeqs.clear();
    this._pendingPlays.clear();
    this._localRematchWanted = false;
    this._remoteRematchWanted = false;
    this._clearTimer('_playRetryTimer');
  }

  _teardown(sendBye = false) {
    if (sendBye && this._channelKey) {
      try {
        this._send('bye', { id: this.selfId }, this.opponent?.id || null);
      } catch (_) {}
    }
    this._clearAllTimers();
    this._closeChannelOnly();
    this._seenMsgIds.clear();
    this._resetMatchCounters();

    this.roomCode = '';
    this.role = 'offline';
    this.state = 'idle';
    this.opponent = null;
    this.pingMs = 0;
    this._intent = 'none';
    this._matchId = '';
    this._startedMatchId = '';
    this._pendingWelcome = null;
    this._pairing = false;
    this._pairingTarget = '';
    this._pairingCode = '';
    this._lastPeerActivityAt = 0;
  }

  _onRtcPeerJoin(entry, rtcId) {
    // Re-announce presence immediately when a fresh WebRTC data channel opens
    try {
      if (this.state === 'searching' && !this._pairing) {
        const env = this._makeEnvelope('hello_lobby', {
          profile: this._profile,
          mode: this._profile.mode,
          ts: Date.now(),
        });
        this._sendOnTransport(entry, env, rtcId);
      } else if (this.state === 'waiting') {
        if (this.role === 'guest') {
          const env = this._makeEnvelope('hello', {
            profile: this._profile,
            intent: 'join',
          });
          this._sendOnTransport(entry, env, rtcId);
        } else if (this.role === 'host') {
          const env = this._makeEnvelope('host_ready', {
            profile: this._profile,
          });
          this._sendOnTransport(entry, env, rtcId);
        }
      } else if (this.state === 'connected' && this.role === 'host' && this._pendingWelcome) {
        const env = this._makeEnvelope('welcome', this._pendingWelcome, this.opponent?.id || null);
        this._sendOnTransport(entry, env, rtcId);
      }
    } catch (_) {}
  }

  _onRtcPeerLeave(entry, rtcId) {
    // Remove only the dropped route; rely on explicit 'bye' or 8s heartbeat timeout
    // so a blip on 1 of 3 parallel relays never kills a healthy match.
    for (const [logicalId, routes] of this._rtcPeerRoutes.entries()) {
      const r = routes.get(entry.id);
      if (r && r.rtcId === rtcId) {
        routes.delete(entry.id);
        if (routes.size === 0) {
          this._rtcPeerRoutes.delete(logicalId);
        }
      }
    }
  }

  _makeEnvelope(type, payload = {}, to = null) {
    return {
      mid: makeId('msg'),
      from: this.selfId,
      to,
      type,
      payload,
    };
  }

  _sendOnTransport(transport, env, rtcId = undefined) {
    try {
      const res = rtcId !== undefined ? transport.sendRaw(env, rtcId) : transport.sendRaw(env);
      if (res && typeof res.catch === 'function') res.catch(() => {});
    } catch (_) {}
  }

  _send(type, payload = {}, to = null) {
    if (!this._channelKey) return;
    const env = this._makeEnvelope(type, payload, to);

    // Local BroadcastChannel
    if (this._bc) {
      try {
        this._bc.postMessage(env);
      } catch (_) {}
    }

    // Parallel WebRTC relays
    if (to && this._rtcPeerRoutes.has(to)) {
      const routes = this._rtcPeerRoutes.get(to);
      for (const route of routes.values()) {
        this._sendOnTransport(route.transport, env, route.rtcId);
      }
      return;
    }

    for (const t of this._transports) {
      if (t.peers.size > 0) {
        this._sendOnTransport(t, env);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Incoming Message Deduplication & Routing
  // --------------------------------------------------------------------------

  _recordMsgId(mid) {
    if (!mid) return true;
    if (this._seenMsgIds.has(mid)) return false;
    this._seenMsgIds.add(mid);
    while (this._seenMsgIds.size > MAX_SEEN_MSGS) {
      const oldest = this._seenMsgIds.values().next().value;
      this._seenMsgIds.delete(oldest);
    }
    return true;
  }

  _handleEnvelope(env) {
    if (!env || typeof env !== 'object') return;
    if (!this._recordMsgId(env.mid)) return;

    const from = env.from;
    const type = env.type;
    const payload = env.payload || {};

    if (this.opponent && from === this.opponent.id) {
      this._lastPeerActivityAt = Date.now();
    }

    switch (type) {
      case 'hello_lobby':
        this._onHelloLobby(from, payload);
        break;
      case 'pair_invite':
        this._onPairInvite(from, payload);
        break;
      case 'pair_ack':
        this._onPairAck(from, payload);
        break;
      case 'host_ready':
        this._onHostReady(from, payload);
        break;
      case 'hello':
        this._onHello(from, payload);
        break;
      case 'welcome':
        this._onWelcome(from, payload);
        break;
      case 'start':
        this._onStart(from, payload);
        break;
      case 'play':
        this._onPlay(from, payload);
        break;
      case 'play_ack':
        this._onPlayAck(from, payload);
        break;
      case 'snap':
        this._onSnap(from, payload);
        break;
      case 'emote':
        this._onEmoteMsg(from, payload);
        break;
      case 'rematch_req':
        this._onRematchReq(from, payload);
        break;
      case 'ping':
        this._onPing(from, payload);
        break;
      case 'pong':
        this._onPong(from, payload);
        break;
      case 'bye':
        this._onBye(from);
        break;
      default:
        break;
    }
  }

  // --------------------------------------------------------------------------
  // Quick Match Lobby Protocol (cr-quickmatch-v2)
  // --------------------------------------------------------------------------

  _onHelloLobby(peerId, payload) {
    if (this.state !== 'searching' || this._pairing) return;
    if (!peerId || peerId === this.selfId) return;

    if (this.selfId < peerId) {
      // Deterministic initiator creates a fresh private room code and invites peer
      this._pairing = true;
      this._pairingTarget = peerId;
      this._pairingCode = generateRoomCode();

      const invitePayload = {
        matchCode: this._pairingCode,
        hostId: this.selfId,
        hostProfile: this._profile,
      };
      this._send('pair_invite', invitePayload, peerId);

      // Retry invite once in case WebRTC channel was still warming up
      this._clearTimer('_pairRetryTimer');
      this._pairRetryTimer = setTimeout(() => {
        if (this.state === 'searching' && this._pairing && this._pairingTarget === peerId) {
          this._send('pair_invite', invitePayload, peerId);
        }
      }, 600);

      // If peer never acks (e.g. already paired with someone else), resume search cleanly
      this._clearTimer('_pairTimeoutTimer');
      this._pairTimeoutTimer = setTimeout(() => {
        if (this.state === 'searching' && this._pairing && this._pairingTarget === peerId) {
          this._pairing = false;
          this._pairingTarget = '';
          this._pairingCode = '';
          this._emitStatus('Searching for opponent…');
        }
      }, 2600);

      this._emitStatus('Opponent found · Connecting…');
    } else {
      // Larger ID immediately answers directly so the smaller ID pairs without waiting 1.2s
      this._send(
        'hello_lobby',
        {
          profile: this._profile,
          mode: this._profile.mode,
          ts: Date.now(),
        },
        peerId
      );
    }
  }

  _onPairInvite(peerId, payload) {
    if (this.state !== 'searching' || this._pairing) return;
    const matchCode = sanitizeRoomCode(payload.matchCode);
    if (!matchCode) return;

    this._pairing = true;
    this._pairingTarget = peerId;
    this._pairingCode = matchCode;

    // Acknowledge immediately on lobby channel before switching into the match room
    this._send('pair_ack', { matchCode }, peerId);
    this._emitStatus('Opponent found · Joining match…');

    this._clearTimer('_pairSwitchTimer');
    this._pairSwitchTimer = setTimeout(() => {
      if (this.state !== 'searching') return;
      this._enterQuickMatchRoom(matchCode, 'guest');
    }, 90);
  }

  _onPairAck(peerId, payload) {
    if (this.state !== 'searching' || !this._pairing) return;
    if (peerId !== this._pairingTarget) return;
    const matchCode = sanitizeRoomCode(payload.matchCode);
    if (!matchCode || matchCode !== this._pairingCode) return;

    this._clearTimer('_pairRetryTimer');
    this._clearTimer('_pairTimeoutTimer');
    this._enterQuickMatchRoom(matchCode, 'host');
  }

  _enterQuickMatchRoom(matchCode, assignedRole) {
    const savedProfile = this._profile;
    this._clearAllTimers();
    this._closeChannelOnly();
    this._seenMsgIds.clear();
    this._resetMatchCounters();

    this._pairing = false;
    this._pairingTarget = '';
    this._pairingCode = '';
    this._profile = savedProfile;
    this.roomCode = matchCode;
    this.role = assignedRole;
    this.state = 'waiting';
    this._intent = assignedRole === 'host' ? 'host' : 'join';
    this._disconnectedFired = false;

    this._openChannel(`cr-room-${this.roomCode}`);
    this._emitStatus('Connecting to opponent…');

    if (assignedRole === 'host') {
      this._send('host_ready', { profile: this._profile });
      this._helloTimer = setInterval(() => {
        if (this.state !== 'waiting' || this.role !== 'host') {
          this._clearTimer('_helloTimer');
          return;
        }
        this._send('host_ready', { profile: this._profile });
      }, 1000);
    } else {
      this._send('hello', { profile: this._profile, intent: 'join' });
      this._helloTimer = setInterval(() => {
        if (this.state !== 'waiting' || this.role !== 'guest') {
          this._clearTimer('_helloTimer');
          return;
        }
        this._send('hello', { profile: this._profile, intent: 'join' });
      }, 800);
    }
  }

  // --------------------------------------------------------------------------
  // Room Handshake Protocol (hello -> welcome -> start)
  // --------------------------------------------------------------------------

  _onHostReady(peerId, payload) {
    if (this.state !== 'waiting' || this.role !== 'guest') return;
    if (!peerId || peerId === this.selfId) return;
    // Respond immediately with hello so handshake starts right away
    this._send('hello', { profile: this._profile, intent: 'join' }, peerId);
  }

  _onHello(peerId, payload) {
    if (!peerId || peerId === this.selfId) return;

    // Already playing against someone else — ignore stray visitors
    if (this.state === 'playing' && this.opponent && this.opponent.id !== peerId) {
      return;
    }

    const peerProfile = normalizeProfile(payload.profile);

    // Edge case: two friends BOTH clicked "Join" on the same room code!
    // Deterministically elect Host if selfId < peerId.
    if (this.role === 'guest' && this.state === 'waiting') {
      if (this.selfId < peerId) {
        this.role = 'host';
        this._intent = 'host';
        this._clearTimer('_helloTimer');
      } else {
        // Defer to peerId as Host; echo our hello back immediately so they receive it
        this._send('hello', { profile: this._profile, intent: 'join' }, peerId);
        return;
      }
    }

    if (this.role !== 'host') return;

    // If we already sent welcome for this opponent while waiting for start, re-send it
    if (this.state === 'connected' && this.opponent && this.opponent.id === peerId && this._pendingWelcome) {
      this._send('welcome', this._pendingWelcome, peerId);
      return;
    }

    if (this.state === 'waiting') {
      this._beginHostMatchHandshake(peerId, peerProfile);
    }
  }

  _beginHostMatchHandshake(peerId, peerProfile) {
    this._clearTimer('_helloTimer');
    this._clearTimer('_welcomeTimer');
    this._resetMatchCounters();

    this.opponent = {
      id: peerId,
      name: peerProfile.name,
      trophies: peerProfile.trophies,
      deck: peerProfile.deck.slice(),
    };
    this._lastPeerActivityAt = Date.now();
    this.state = 'connected';

    const matchId = makeId('match');
    this._matchId = matchId;

    const welcomePayload = {
      matchId,
      mode: this._profile.mode,
      arenaIndex: this._profile.arenaIndex,
      hostProfile: this._profile,
      guestProfile: peerProfile,
    };
    this._pendingWelcome = welcomePayload;

    this._emitStatus('Opponent joined · Starting match…');
    this._send('welcome', welcomePayload, peerId);

    // Retry welcome until guest replies with 'start'
    let attempts = 0;
    this._welcomeTimer = setInterval(() => {
      if (this.state !== 'connected' || this._matchId !== matchId) {
        this._clearTimer('_welcomeTimer');
        return;
      }
      attempts++;
      if (attempts > 10) {
        this._clearTimer('_welcomeTimer');
        return;
      }
      this._send('welcome', welcomePayload, peerId);
    }, 800);

    this._startHeartbeat();
  }

  _onWelcome(peerId, payload) {
    if (!peerId || peerId === this.selfId) return;
    const matchId = String(payload.matchId || '');
    if (!matchId) return;

    // Duplicate welcome for a match we already started: re-send 'start' ack cleanly
    if (this._startedMatchId === matchId && this.state === 'playing') {
      this._send('start', { matchId, guestProfile: this._profile }, peerId);
      return;
    }

    const hostProfile = normalizeProfile(payload.hostProfile);
    const mode = typeof payload.mode === 'string' && payload.mode ? payload.mode : 'standard';
    const arenaIndex = Number.isFinite(Number(payload.arenaIndex))
      ? Math.max(1, Math.floor(Number(payload.arenaIndex)))
      : hostProfile.arenaIndex;

    this._clearTimer('_helloTimer');
    this._resetMatchCounters();

    this.role = 'guest';
    this._matchId = matchId;
    this._startedMatchId = matchId;
    this.opponent = {
      id: peerId,
      name: hostProfile.name,
      trophies: hostProfile.trophies,
      deck: hostProfile.deck.slice(),
    };
    this._lastPeerActivityAt = Date.now();
    this.state = 'playing';

    // Confirm start back to Host
    this._send('start', { matchId, guestProfile: this._profile }, peerId);

    this._startHeartbeat();
    this._emitStatus();

    safeCall(this.onMatchStart, {
      role: 'guest',
      mode,
      arenaIndex,
      playerDeck: this._profile.deck.slice(),
      enemyDeck: hostProfile.deck.slice(),
      opponentName: hostProfile.name,
      opponentTrophies: hostProfile.trophies,
    });
  }

  _onStart(peerId, payload) {
    if (this.role !== 'host') return;
    if (!this.opponent || peerId !== this.opponent.id) return;
    const matchId = String(payload.matchId || '');
    if (!matchId || matchId !== this._matchId) return;
    if (this._startedMatchId === matchId) return;

    this._clearTimer('_welcomeTimer');
    this._startedMatchId = matchId;
    this._pendingWelcome = null;
    this._lastPeerActivityAt = Date.now();
    this.state = 'playing';

    if (payload.guestProfile) {
      const gp = normalizeProfile(payload.guestProfile);
      this.opponent = {
        id: peerId,
        name: gp.name,
        trophies: gp.trophies,
        deck: gp.deck.slice(),
      };
    }

    this._startHeartbeat();
    this._emitStatus();

    safeCall(this.onMatchStart, {
      role: 'host',
      mode: this._profile.mode,
      arenaIndex: this._profile.arenaIndex,
      playerDeck: this._profile.deck.slice(),
      enemyDeck: this.opponent.deck.slice(),
      opponentName: this.opponent.name,
      opponentTrophies: this.opponent.trophies,
    });
  }

  // --------------------------------------------------------------------------
  // Gameplay Sync: Plays, Snapshots, Emotes, Rematch
  // --------------------------------------------------------------------------

  _onPlay(peerId, payload) {
    if (this.role !== 'host' || this.state !== 'playing') return;
    if (!this.opponent || peerId !== this.opponent.id) return;
    if (payload.matchId && this._matchId && payload.matchId !== this._matchId) return;

    const seq = Number(payload.seq);
    if (!Number.isFinite(seq)) return;

    // Always ACK so Guest stops retrying
    this._send('play_ack', { matchId: this._matchId, seq }, peerId);

    // Deduplicate by seq so a card drop is NEVER executed twice
    if (this._seenPlaySeqs.has(seq)) return;
    this._seenPlaySeqs.add(seq);
    while (this._seenPlaySeqs.size > 200) {
      const oldest = this._seenPlaySeqs.values().next().value;
      this._seenPlaySeqs.delete(oldest);
    }

    safeCall(this.onGuestPlay, {
      handIndex: Number(payload.handIndex),
      gx: Number(payload.gx),
      gy: Number(payload.gy),
    });
  }

  _onPlayAck(peerId, payload) {
    if (!this.opponent || peerId !== this.opponent.id) return;
    const seq = Number(payload.seq);
    if (!Number.isFinite(seq)) return;
    this._pendingPlays.delete(seq);
    if (this._pendingPlays.size === 0) {
      this._clearTimer('_playRetryTimer');
    }
  }

  _ensurePlayRetryLoop() {
    if (this._playRetryTimer != null) return;
    this._playRetryTimer = setInterval(() => {
      if (this.state !== 'playing' || !this.opponent || this._pendingPlays.size === 0) {
        this._clearTimer('_playRetryTimer');
        return;
      }
      const now = Date.now();
      for (const [seq, entry] of this._pendingPlays.entries()) {
        if (entry.attempts >= PLAY_MAX_ATTEMPTS) {
          this._pendingPlays.delete(seq);
          continue;
        }
        if (now - entry.sentAt >= PLAY_RETRY_INTERVAL_MS) {
          entry.attempts++;
          entry.sentAt = now;
          this._send('play', entry.payload, this.opponent.id);
        }
      }
      if (this._pendingPlays.size === 0) {
        this._clearTimer('_playRetryTimer');
      }
    }, PLAY_RETRY_INTERVAL_MS);
  }

  _onSnap(peerId, payload) {
    if (this.role !== 'guest' || this.state !== 'playing') return;
    if (!this.opponent || peerId !== this.opponent.id) return;
    if (payload.matchId && this._matchId && payload.matchId !== this._matchId) return;

    const seq = Number(payload.seq);
    if (!Number.isFinite(seq) || seq <= this._lastRecvSnapSeq) return;
    this._lastRecvSnapSeq = seq;

    safeCall(this.onHostSnapshot, payload.snap);
  }

  _onEmoteMsg(peerId, payload) {
    if (!this.opponent || peerId !== this.opponent.id) return;
    safeCall(this.onEmote, payload.emoteId);
  }

  _onRematchReq(peerId, payload) {
    if (!this.opponent || peerId !== this.opponent.id) return;
    if (payload.profile) {
      const p = normalizeProfile(payload.profile);
      this.opponent = {
        id: peerId,
        name: p.name,
        trophies: p.trophies,
        deck: p.deck.slice(),
      };
    }
    this._remoteRematchWanted = true;
    safeCall(this.onRematchRequest);

    if (this._localRematchWanted && this._remoteRematchWanted && this.role === 'host') {
      this._beginHostMatchHandshake(this.opponent.id, this.opponent);
    }
  }

  // --------------------------------------------------------------------------
  // Heartbeats (1.5s ping/pong) & Disconnect Detection (> 8s timeout)
  // --------------------------------------------------------------------------

  _startHeartbeat() {
    if (this._heartbeatTimer != null) return;
    if (!this._lastPeerActivityAt) this._lastPeerActivityAt = Date.now();

    // Send an immediate ping so initial pingMs populates quickly
    if (this.opponent) {
      this._send('ping', { t: Date.now() }, this.opponent.id);
    }

    this._heartbeatTimer = setInterval(() => {
      if ((this.state !== 'connected' && this.state !== 'playing') || !this.opponent) {
        this._clearTimer('_heartbeatTimer');
        return;
      }
      const now = Date.now();
      const limit = this.state === 'connected' ? HANDSHAKE_TIMEOUT_MS : DISCONNECT_TIMEOUT_MS;
      if (this._lastPeerActivityAt > 0 && now - this._lastPeerActivityAt > limit) {
        this._triggerDisconnect('Opponent connection timed out');
        return;
      }
      this._send('ping', { t: now }, this.opponent.id);
    }, HEARTBEAT_MS);
  }

  _onPing(peerId, payload) {
    if (!this.opponent || peerId !== this.opponent.id) return;
    this._send('pong', { t: payload.t }, peerId);
  }

  _onPong(peerId, payload) {
    if (!this.opponent || peerId !== this.opponent.id) return;
    const sentAt = Number(payload.t);
    if (!Number.isFinite(sentAt)) return;
    const rtt = Math.max(1, Math.min(9999, Math.round(Date.now() - sentAt)));
    this.pingMs = this.pingMs > 0 ? Math.round(this.pingMs * 0.4 + rtt * 0.6) : rtt;
    this._emitStatus();
  }

  _onBye(peerId) {
    if (!this.opponent || peerId !== this.opponent.id) return;
    this._triggerDisconnect('Opponent left the match');
  }

  _triggerDisconnect(reason) {
    if (this._disconnectedFired) return;
    this._disconnectedFired = true;
    this._teardown(false);
    this._emitStatus('Disconnected');
    safeCall(this.onDisconnect, reason);
  }

  // --------------------------------------------------------------------------
  // Status Emission
  // --------------------------------------------------------------------------

  _computeStatusText() {
    switch (this.state) {
      case 'idle':
        return 'Offline';
      case 'searching':
        return this.connectedRelays > 0 ? 'Searching online…' : 'Searching for opponent…';
      case 'waiting':
        if (this.role === 'host') {
          return this.connectedRelays > 0 ? 'Online · Waiting for opponent…' : 'Waiting for opponent…';
        }
        return this.connectedRelays > 0 ? 'Online · Joining room…' : 'Joining room…';
      case 'connected':
        return 'Opponent connected · Starting…';
      case 'playing':
        return this.pingMs > 0 ? `Online · ${this.pingMs}ms` : 'Online · Connected';
      default:
        return 'Offline';
    }
  }

  _emitStatus(overrideText = '') {
    const online =
      this.state !== 'idle' &&
      (this.connectedRelays > 0 || this._bc !== null || this.state === 'connected' || this.state === 'playing');
    safeCall(this.onStatusChange, {
      state: this.state,
      role: this.role,
      roomCode: this.roomCode,
      statusText: overrideText || this._computeStatusText(),
      online,
      pingMs: this.pingMs,
      opponent: this.opponent
        ? {
            id: this.opponent.id,
            name: this.opponent.name,
            trophies: this.opponent.trophies,
            deck: this.opponent.deck.slice(),
          }
        : null,
    });
  }
}
