---
title: Fliplet.Session
description: "Sign users in by email code or link, reset passwords, and read, write, and clear the current user session in Fliplet apps."
type: api-reference
tags: [js-api, session]
v3_relevant: true
deprecated: false
category: identity
capabilities: [session, auth session, login state, current user session, offline session, signin state, passport, sso session, connected account, email sign-in, passwordless login, one-time code, magic link, password reset]
---
# `Fliplet.Session`

Read, write, and clear the current user session — including cached offline sessions — for authentication state in Fliplet apps.

## Get and set values

### Get the current session

```js
// Get the session using the locally cached offline data.
// This is fast and work across all network conditions.
Fliplet.User.getCachedSession().then(function onCachedSessionRetrieved(session) {
  // Use the session for UI state; do not log authentication fields.
});

// Request the current session. If the request fails, get() can return
// a stored session; use the fresh-read method below for access checks.
Fliplet.Session.get().then(function onSessionRetrieved(session) {
  // Use the session for UI state; do not log authentication fields.
});
```

### Read the session without a stored-session fallback

Use `Fliplet.Session.run({ url: 'v1/session', cache: false })` when a failed session read must stop an operation. Include `fliplet-session` in an app action's dependencies. The promise resolves to a response object containing `session`; it rejects when the request fails. Treat a missing or malformed `response.session` as a failed access check.

```js
const response = await Fliplet.Session.run({ url: 'v1/session', cache: false });
const session = response && response.session;
const login = session && session.entries && session.entries.dataSource;
// For Data Source login, login.dataSourceId identifies the login Data Source
// and login.id identifies its authenticated entry. Check the intended source
// and operation's permissions before granting access.
```

`Fliplet.Session.get()` also requests the session, but can fall back to a stored session if the request fails. `Fliplet.User.getCachedSession()` is appropriate for cached UI decisions; neither a cached result nor the existence of a session establishes permission for a private operation. In a server action, use the fresh read above and follow [caller authorization](core/app-actions-v3#authorize-callers-before-accessing-private-data). Do not log the session response or its authentication fields.

### Get a key from the current session

```js
Fliplet.Session.get(key).then(function onSessionKeyRetrieved(value) {
  console.log(value);
});
```

### Set new values into the current session

```js
Fliplet.Session.set({ foo: 'bar' }).then(function onSessionUpdated() {
  // session data has successfully been set here
});
```

### Clear all values from the current session

```js
Fliplet.Session.clear().then(function onSessionCleared() {
  // session has been cleared when this runs
});
```

---

## Passports

### Log out the user from a passport

The `logout()` function requires the first parameter to be the passport type to log out from. Valid inputs are `saml2`, `dataSource` and `flipletLogin`.

```js
Fliplet.Session.logout('dataSource').then(function () {
  // here you can redirect (or else) once log out is acknowledged from the server
});
```

### Log out from all passports

If you don't provide a specific passport type to the `logout()` function, the user will be logged out from all its passports. This is useful to code a generic "log out" feature instead of relying on a specific login component.

```js
Fliplet.Session.logout().then(function onSessionDestroyed() {
  // user has been logged out
});
```

---

## Sign in with email

Sign in with email signs a user in to a data source without a password. Fliplet emails a 6-character code, and a sign-in link when the app can take one, to an address in the data source; the app exchanges the code or link for a `dataSource` session. The server generates, stores, sends and checks the code. Use it for passwordless login, one-time codes, magic links, email verification and password reset.

Never generate, send, store or compare sign-in, verification or reset codes in app code. Use the calls below instead.

### Set up the data source

Both calls need a `validation.email` block in the users data source's definition. Without it they reject with "The verification functionality has not been enabled for this app."

```json
{
  "validation": {
    "email": {
      "matchColumn": "Email",
      "toColumn": "Email",
      "expire": 10,
      "template": {
        "subject": "Sign in to {{appName}}",
        "html": "<p>Your code is <strong>{{code}}</strong>. It works for {{expireDescription}}.</p>{{#if link}}<p><a href=\"{{link}}\">Sign in</a></p>{{/if}}"
      }
    }
  }
}
```

| Field | Description |
|---|---|
| `matchColumn` | Column the typed address is looked up in. The match is exact and case-insensitive, so store addresses trimmed. |
| `toColumn` | Column holding the address the email is sent to. Usually the same as `matchColumn`. |
| `expire` | Minutes the code works for. If it is not set, the code works for 24 hours. Set it to a short value, for example `10`. |
| `template` | Optional `{ subject, html }`, rendered on the server with Handlebars. If it is not set, Fliplet sends its own sign-in email. |

Variables available in the template:

- `{{code}}` — the code.
- `{{expire}}` and `{{expireDescription}}` — the code's lifetime in minutes, and as text such as "10 minutes".
- `{{link}}` and `{{linkExpireDescription}}` — the sign-in link and its lifetime. Both are empty strings when the email carries the code only, so put everything about the link inside `{{#if link}}`.
- `{{appName}}`, `{{appIcon}}`, `{{organisationName}}` and `{{email}}` (the recipient).
- Any other column of the matched row, for example `{{FirstName}}`.

Leave `domain` and `domains` unset unless you want accounts created on request: when the app's `signIn` settings (below) do not point at this data source and `domain` is set, an unknown address on a listed domain gets a new row.

### When the email carries a link

A code-only email is a normal outcome, so the app always shows a code field and never promises a link. The email carries a link only when all of these hold:

- `app.settings.signIn.dataSourceId` is this data source.
- The request comes from the web, not a native app.
- The app has a published web version with a web address, and its native build would not open that address itself.
- Sign-in links are switched on for the Fliplet environment.

The link opens the published web app on its login route. `app.settings.signIn` is only needed for the link:

| Setting | Description |
|---|---|
| `dataSourceId` | The users data source. Without it, or pointing at another data source, no email carries a link. |
| `loginPath` | The route the link opens. Defaults to `/login`. |
| `hashRouting` | `true` for hash URLs, `false` for history URLs (V3 Vue apps on the web use history URLs, so set `false`). Defaults to `true`, so always set it. |
| `linkLifetimeMinutes` | Minutes the link works for, from 1 to 60. Defaults to 10. |

When `signIn.dataSourceId` points at this data source, `signIn.allowedDomains`, `signIn.createAccountForAllowedDomains` and `signIn.noAccountTemplate` also apply, in place of the data source's own domain settings.

### Send the sign-in email

`Fliplet.Session.sendSignInEmail({ dataSourceId, email })` asks the server to email a code (and a link, when allowed) to the address.

```js
try {
  await Fliplet.Session.sendSignInEmail({
    dataSourceId: 123,
    email: emailInput.trim()
  });
  // Show the "enter the code" step
} catch (error) {
  // Stay on the email step and show a fixed line, such as
  // "We couldn't send the email. Check the address and try again."
}
```

- It resolves (HTTP 204) for every well-formed address, whether or not the address has an account. The server answers before it looks the address up, so the response never tells whether an account exists or whether the email was delivered.
- An address with no account is sent a "no account" email and nothing is stored, unless the domain settings create an account for it.
- A new request for the same address replaces the earlier code and link: only the newest email works.
- It rejects when `dataSourceId` or `email` is missing, when the address is not a valid email address, when the data source has no `validation.email` block, when sign in with email is not set up on the Fliplet environment ("Sign in with email is not available."), and when a [rate limit](#rate-limits) is reached.

### Sign in with the code

Pass the address and the code the user typed to `Fliplet.Session.authorize()`. Case and separators in the code are ignored.

```js
try {
  const result = await Fliplet.Session.authorize({
    passport: 'dataSource',
    dataSourceId: 123,
    email: email,
    code: codeInput.trim()
  });
  // result.session is the new session, result.entry the signed-in row
} catch (error) {
  // Keep the user on this step and show one fixed line, such as
  // "That code didn't work. Check it and try again, or resend the email."
}
```

It resolves with `{ session, entry }`: the session read back after sign-in, and the user's data source row.

### Sign in with the link

When a sign-in link opens the app, Fliplet removes its `fl_signin` parameter from the address before any app code runs. On the login screen, call `Fliplet.Session.getPendingSignIn()` once: it returns `{ dataSourceId, entryId, token }` the first time and `null` on every later call. Do not read the parameter from the address yourself.

```js
const pending = Fliplet.Session.getPendingSignIn();

if (pending) {
  try {
    const result = await Fliplet.Session.authorize({
      passport: 'dataSource',
      dataSourceId: pending.dataSourceId,
      entryId: pending.entryId,
      token: pending.token
    });
    // Signed in: result.session, result.entry
  } catch (error) {
    // Show the email step with one fixed line, such as
    // "This link can't be used. Enter your email to get a new one."
  }
}
```

A link works once, for `signIn.linkLifetimeMinutes`, and only in the browser session that requested it. The code works in any browser or device.

### Codes, attempts and failures

- The code is 6 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no `0`, `O`, `1` or `I`), generated with a cryptographic random generator and stored only as a keyed hash.
- It works for `validation.email.expire` minutes, or 24 hours when that is not set.
- Each address has one pending sign-in at a time. A new email replaces it, and a successful sign-in clears it, so each code and link works once.
- Five wrong tries cancel the pending sign-in. Wrong codes and links opened in another browser count together. After that, the user has to request a new email.
- When the server refuses a code or link, it answers HTTP 400 with `{ message, type }`. For a code, `type` is `CODE_INVALID` ("The code is not valid."), whether the code was wrong, expired or used up, or the address has no account. A link can fail with `LINK_EXPIRED`, `LINK_OTHER_BROWSER`, `LINK_USED`, `LINK_INVALID` or `CODE_ATTEMPTS_EXCEEDED`. A data source without `validation.email`, an environment without sign in with email (`LINK_DISABLED`), a server error or a rate limit answers differently.

Show one fixed line for a failed code and one for a failed link. Do not show the server's message or branch on `type`: a screen that tells the reasons apart helps someone probing an address or a link.

### Rate limits

| Call | Limits |
|---|---|
| `sendSignInEmail` | 5 requests per browser session in 30 minutes, then blocked for 30 minutes. 21 requests per address per hour. |
| `authorize` with a code or link | 5 tries per browser session in 30 minutes, then blocked for 30 minutes. 21 code tries per address per hour. A successful sign-in resets both. |

A request over a limit rejects with HTTP 429 and a message saying when to try again. See [Rate limiting](../Rate-limiting-for-API.md). Treat it like any other failure and show the same fixed line.

### Sign in with a password

A data source with a password column uses the `where` form of `authorize()`. It resolves with `{ session }`.

```js
await Fliplet.Session.authorize({
  passport: 'dataSource',
  dataSourceId: 123,
  where: {
    Email: email,
    Password: password
  }
});
```

See [V3 authentication patterns](v3/auth.md) for login screens, session checks and route guards.

### Set a new password

`Fliplet.Session.updateUserPassword({ newPassword, passwordColumn })` sets the signed-in user's password. Use it after an email sign-in to reset a forgotten password.

```js
await Fliplet.Session.updateUserPassword({
  newPassword: newPassword,
  passwordColumn: 'Password'
});
// The user is now signed out: send them to the login screen
```

- The user must be signed in to the data source, for example with the code from `sendSignInEmail`.
- The data source needs a `validation.email` block (sign in with email needs one anyway). Set its `passwordColumn` to the password column: the server uses it ahead of the `passwordColumn` you pass, and if neither is set the password is saved under a key named `undefined`.
- The new password goes through the data source's `beforeQuery` hooks, so a hash hook that runs on `beforeQuery` hashes it, as it does for a password login.
- Common passwords are refused.
- On success the user is signed out of every login in the session, not just the data source, and must sign in again with the new password.

---

## Read details about connected accounts

If your app contains a login component (either DataSource, SAML2 or Fliplet) you can use the session to check whether the user is logged in and in and some of the connected account(s) details:

```js
Fliplet.User.getCachedSession().then(function(session) {
  if (session && session.entries) {
    // the user is logged in;

    // check if the user is connected to a dataSource login
    if (session.entries.dataSource) {
      // user is logged in against a Fliplet dataSource
    }

    // check if the user is connected to a SAML2 login
    if (session.entries.saml2) {
      // user is logged in against your company's SAML2
    }

    // check if the user is connected to a Fliplet login
    if (session.entries.flipletLogin) {
      // user is logged in with a Fliplet Studio account
    }
  } else {
    // not logged in
  }
});
```

Data for the connected account(s) can also be read and used as necessary:

### Example for dataSource login

```js
Fliplet.User.getCachedSession().then(function (session) {
  var user = _.get(session, 'entries.dataSource.data');

  if (!user) {
    return; // user is not logged in
  }

  // contains all columns found on the connected dataSource entry
  console.log(user);
});
```

### Example for SAML2

```js
Fliplet.User.getCachedSession().then(function (session) {
  var user = _.get(session, 'entries.saml2.user');

  if (!user) {
    return; // user is not logged in
  }

  // contains id, email, firstName, lastName
  console.log(user);
});
```

### Example for Fliplet Studio login

```js
Fliplet.User.getCachedSession().then(function (session) {
  var user = _.get(session, 'entries.flipletLogin');

  if (!user) {
    return; // user is not logged in
  }

  // contains id, email, firstName, lastName, fullName, userRoleId, legacyId
  console.log(user);
});
```

---

## Language (locale)

<p class="warning"><strong>[Closed beta]</strong> This feature is currently in development and it's not available yet to all customers.</p>

### Set the current user's language to a new locale

```js
// Change the language to a new country code
Fliplet.Session.Locale.set('fr');

// Change the language to a new country + territory code
Fliplet.Session.Locale.set('fr-ca');
```

### Get the current user's language

```js
// Get the primary locale in use by the user for the current app
var locale = Fliplet.Env.get('userLocale');

// Get the list of user's locales. As an example, when the locale has been set to "fr-ca"
// the resulting list may be: ['fr-ca', 'fr', 'en-GB', 'en-US', 'en', 'it']
var locales = Fliplet.Env.get('userLocales');

// Get the locale that has previously been set
// in the user's session  with the "set()" method.
// This allows you to check if a language has been explicitly set by the user.
Fliplet.Session.Locale.get().then(function (language) {
  // language will be the locale string you previously set, e.g. "fr-ca"
});
```

### Get the list of locales supported by the current app

```js
// Gets the list of locales defined for the current app as set by the Studio user
var locales = Fliplet.App.Locales.get();
```

---

[Back to API documentation](../API-Documentation)
{: .buttons}
