// crypto.js — KirimMsg E2E Encryption
// Language: JavaScript | Runtime: Browser Web Crypto API
// Scheme: ECDH (P-256) key exchange → AES-GCM-256 per conversation
// Keys: generated per device, public key stored server-side, private key NEVER leaves device

'use strict';

const KirimCrypto = (() => {

    // ── Key storage (IndexedDB) ──────────────────────────────────────────────

    const DB_NAME    = 'kirinmsg_keys';
    const DB_VERSION = 1;
    const STORE_NAME = 'keypairs';

    function openDB() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = e => {
                e.target.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
            };
            req.onsuccess = e => resolve(e.target.result);
            req.onerror   = e => reject(e.target.error);
        });
    }

    async function saveKeyPair(userId, keyPair) {
        const db  = await openDB();
        const pub = await crypto.subtle.exportKey('spki', keyPair.publicKey);
        const prv = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
        return new Promise((resolve, reject) => {
            const tx  = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put({
                id:         String(userId),
                publicKey:  Array.from(new Uint8Array(pub)),
                privateKey: Array.from(new Uint8Array(prv)),
            });
            tx.oncomplete = resolve;
            tx.onerror    = e => reject(e.target.error);
        });
    }

    async function loadKeyPair(userId) {
        const db = await openDB();
        return new Promise((resolve, reject) => {
            const tx  = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).get(String(userId));
            req.onsuccess = async e => {
                const row = e.target.result;
                if (!row) { resolve(null); return; }
                try {
                    const pub = await crypto.subtle.importKey(
                        'spki', new Uint8Array(row.publicKey),
                        { name: 'ECDH', namedCurve: 'P-256' }, true, []
                    );
                    const prv = await crypto.subtle.importKey(
                        'pkcs8', new Uint8Array(row.privateKey),
                        { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']
                    );
                    resolve({ publicKey: pub, privateKey: prv });
                } catch { resolve(null); }
            };
            req.onerror = e => reject(e.target.error);
        });
    }

    // ── Key generation ───────────────────────────────────────────────────────

    async function generateKeyPair() {
        return crypto.subtle.generateKey(
            { name: 'ECDH', namedCurve: 'P-256' },
            true,   // extractable (so we can store in IDB)
            ['deriveKey', 'deriveBits']
        );
    }

    async function exportPublicKey(keyPair) {
        const raw = await crypto.subtle.exportKey('spki', keyPair.publicKey);
        return btoa(String.fromCharCode(...new Uint8Array(raw)));
    }

    async function importPublicKey(b64) {
        const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        return crypto.subtle.importKey(
            'spki', raw,
            { name: 'ECDH', namedCurve: 'P-256' },
            true, []
        );
    }

    // ── Shared secret → AES key ──────────────────────────────────────────────

    async function deriveAESKey(myPrivateKey, theirPublicKey) {
        // ECDH shared secret → HKDF → AES-GCM-256
        const sharedBits = await crypto.subtle.deriveBits(
            { name: 'ECDH', public: theirPublicKey },
            myPrivateKey, 256
        );
        // HKDF to get proper AES key material
        const hkdfKey = await crypto.subtle.importKey(
            'raw', sharedBits, 'HKDF', false, ['deriveKey']
        );
        return crypto.subtle.deriveKey(
            {
                name: 'HKDF',
                hash: 'SHA-256',
                salt: new Uint8Array(32),                  // fixed salt OK for chat (key is already random)
                info: new TextEncoder().encode('KirimMsg-AES-GCM'),
            },
            hkdfKey,
            { name: 'AES-GCM', length: 256 },
            false,   // non-extractable — stays in memory only
            ['encrypt', 'decrypt']
        );
    }

    // ── Encrypt / Decrypt ────────────────────────────────────────────────────

    // returns: base64(iv || ciphertext)
    async function encrypt(aesKey, plaintext) {
        const iv  = crypto.getRandomValues(new Uint8Array(12)); // 96-bit IV
        const enc = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv, tagLength: 128 },
            aesKey,
            new TextEncoder().encode(plaintext)
        );
        // prepend IV
        const out = new Uint8Array(12 + enc.byteLength);
        out.set(iv, 0);
        out.set(new Uint8Array(enc), 12);
        return btoa(String.fromCharCode(...out));
    }

    // input: base64(iv || ciphertext), returns plaintext string
    async function decrypt(aesKey, b64) {
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        const iv    = bytes.slice(0, 12);
        const data  = bytes.slice(12);
        const plain = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv, tagLength: 128 },
            aesKey, data
        );
        return new TextDecoder().decode(plain);
    }

    // ── State ────────────────────────────────────────────────────────────────

    let myKeyPair   = null;         // CryptoKeyPair
    let myPublicB64 = null;         // base64 public key to store server-side
    let aesCache    = new Map();    // conversationId → AESKey (or null=no E2E yet)

    // ── Public API ───────────────────────────────────────────────────────────

    return {

        // Call on login — load or generate device key pair
        async init(userId) {
            myKeyPair = await loadKeyPair(userId);
            if (!myKeyPair) {
                myKeyPair = await generateKeyPair();
                await saveKeyPair(userId, myKeyPair);
                console.log('[E2E] New key pair generated for user', userId);
            } else {
                console.log('[E2E] Key pair loaded from device store');
            }
            myPublicB64 = await exportPublicKey(myKeyPair);
            return myPublicB64;
        },

        // Returns this device's public key (base64) — upload to server
        getPublicKey() { return myPublicB64; },

        // Set up AES key for a conversation given the other user's public key (base64 from server)
        async setupConversation(conversationId, theirPublicKeyB64) {
            if (!theirPublicKeyB64 || aesCache.has(conversationId)) return;
            try {
                const theirPub = await importPublicKey(theirPublicKeyB64);
                const aes      = await deriveAESKey(myKeyPair.privateKey, theirPub);
                aesCache.set(conversationId, aes);
                console.log(`[E2E] Session established for conv ${conversationId}`);
            } catch (e) {
                console.warn(`[E2E] Key setup failed for conv ${conversationId}:`, e);
                aesCache.set(conversationId, null); // mark as unavailable
            }
        },

        // Encrypt a message — returns encrypted base64 or plain if no key
        async encryptMsg(conversationId, plaintext) {
            const aes = aesCache.get(conversationId);
            if (!aes) return { text: plaintext, encrypted: false };
            const cipher = await encrypt(aes, plaintext);
            return { text: cipher, encrypted: true };
        },

        // Decrypt — returns plaintext or original if fails / not encrypted
        async decryptMsg(conversationId, cipherOrPlain, isEncrypted) {
            if (!isEncrypted) return cipherOrPlain;
            const aes = aesCache.get(conversationId);
            if (!aes) return '[🔒 Pesan terenkripsi — kunci tidak tersedia]';
            try {
                return await decrypt(aes, cipherOrPlain);
            } catch {
                return '[🔒 Gagal dekripsi]';
            }
        },

        isReady(conversationId) {
            return aesCache.has(conversationId) && aesCache.get(conversationId) !== null;
        },

        // Check WebCrypto availability
        isSupported() {
            return !!(window.crypto && window.crypto.subtle);
        },
    };
})();

// expose globally
window.KirimCrypto = KirimCrypto;
