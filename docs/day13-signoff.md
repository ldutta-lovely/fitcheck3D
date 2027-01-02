# Day 13 account and cloud sync

The fitting room supports email registration, sign-in, and sign-out through the backend. A new account starts with the current body profile. Signing in to an existing account restores its default profile and saved looks. Body edits sync after a short delay, and look saves and deletions sync as they happen. Changes appear on another device after sign-in, reload, or **Sync now**. When two devices edit the profile concurrently, the last successful write wins. [Backend account and storage contract](https://github.com/ldutta-lovely/fitcheck3D/blob/a93103381d106c1e79e73ed0156786f096f25c1f/docs/API_CONTRACT_V1.md)

Guest profiles and looks still use browser storage. **Import browser looks** copies guest looks into the active account. Signed-in data and pending changes are cached separately per account, so a temporary outage leaves the profile and saved outfits usable in that browser. Sync retries on reconnect or through **Sync now**. Sign-out clears the local session and returns to the guest profile and looks. The bearer token is stored in the tab’s session storage and the password is used only for the sign-in or registration request.

The backend accepts garment snapshots with silhouette, color, fabric pattern, price, and product link. Uploaded photos stay in the local look cache. A look restored on a different device uses the saved garment attributes. When a create response is lost, the client checks for an equivalent cloud snapshot before attempting another create.

## Verification

The production Chrome audit used separate desktop and 360 px mobile sessions against the backend’s temporary in-memory storage. It registered an account, imported a guest look, switched avatars, and verified that the second browser session could restore the profile and looks. A simulated API outage covered saving a look, editing the profile, reloading with the local cache, and syncing after service returned. The audit then verified that a deletion propagated and a different account could not see the first account’s saved looks.

Unit tests cover canceled or expired sessions, account cache isolation, local-only photo data, missed create responses, and pending profile edits and deletions. The local memory store resets when the backend restarts. Hosted account storage still needs verification.

## Run locally

Start the backend on port 4000 as in [Day 11](day11-signoff.md). For a same-origin deployment, route `/api/auth`, `/api/profiles`, and `/api/looks` alongside the existing catalog and size chart routes. A separate deployed backend can use the existing `VITE_CATALOG_API_ORIGIN` with the frontend origin allowed in backend CORS. Serve deployed account traffic over HTTPS.

```sh
npm test -- src/utils/cloudSync.test.js src/utils/affiliate.test.js src/utils/catalogApi.test.js
npm run build
node scripts/browser-audit/account.mjs
```
