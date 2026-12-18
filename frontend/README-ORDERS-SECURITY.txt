NEXORA AI — Orders Security Update

Files changed:
- script.js: per-user local order cache, userId ownership, user-scoped Firestore query,
  pending-delete queue, safer status/delete handling, and auth-triggered loading.
- auth.js: notifies the order engine after Firebase Authentication resolves the current user.
- firestore.rules: rules that allow each signed-in user to access only their own orders.

Files intentionally left unchanged:
- index.html
- style.css
- firebase-config.js
- header-actions.js

IMPORTANT SETUP:
1. Replace the existing project files with the files in this package, preserving the same file names.
2. In Firebase Console > Firestore Database > Rules, replace the current rules with the full contents of firestore.rules, then Publish.
3. Do not loosen the rules or enable broad authenticated reads/writes.
4. Test with one account first: create an order, refresh, change its status, delete it, sign out, and sign in again.
5. The old NEXORA_AI_ORDERS_V1 localStorage key is intentionally not migrated. The user confirmed there is no data to preserve.

Checks performed:
- JavaScript syntax check passed for script.js, auth.js, and header-actions.js using Node.js.
- Firebase runtime behavior and Firestore rules have NOT been tested against the live Firebase project.
