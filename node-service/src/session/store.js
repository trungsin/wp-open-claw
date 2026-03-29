import { config } from '../config/index.js';

/**
 * In-memory session store with TTL expiry.
 * Each session key maps to { data, expiresAt }.
 */
class SessionStore {
  constructor() {
    /** @type {Map<string, { data: any, expiresAt: number }>} */
    this._store = new Map();

    // Cleanup expired sessions every 5 minutes
    setInterval(() => this._cleanup(), 5 * 60 * 1000).unref();
  }

  get(key) {
    const entry = this._store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this._store.delete(key);
      return null;
    }
    return entry.data;
  }

  set(key, data) {
    this._store.set(key, {
      data,
      expiresAt: Date.now() + config.sessionTtl,
    });
  }

  delete(key) {
    this._store.delete(key);
  }

  _cleanup() {
    const now = Date.now();
    for (const [key, entry] of this._store) {
      if (now > entry.expiresAt) this._store.delete(key);
    }
  }
}

export const sessionStore = new SessionStore();
