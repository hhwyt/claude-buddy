// Public half of the Ed25519 key that signs remote/config.json (docs/release.md). The private half lives only on the
// site owner's computer (~/.claudebuddy/remote-config-ed25519.pem, scripts/gen-signing-key.mjs) and never in the repo.
// SHA-256 fingerprint (DER): 0a:9c:8c:d7:db:25:e8:fa:5f:d0:7b:41:94:f8:6d:9b:ab:79:8d:00:25:ec:f0:ab:ee:a2:58:98:b4:8d:65:e4
export const REMOTE_CONFIG_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA3r9HrjowGthm9d6ItMjSBdxy8eKzy1RMOlkFBKbO/jw=
-----END PUBLIC KEY-----
`;
