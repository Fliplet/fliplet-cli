---
title: "V3 Authentication Patterns"
description: V3 authentication patterns for email/password login, session management, logout, and protected routes. Use these patterns when building authentication flows in V3 apps.
type: guide
tags: [js-api, v3, auth, sessions]
v3_relevant: true
deprecated: false
---

# V3 Authentication Patterns

Authentication in V3 apps uses the `Fliplet.Session` API to authenticate users against a Data Source. This page covers email/password login, session checks, logout, forgot-password, and protected route patterns specific to V3 single-page apps.

For SAML2/SSO configuration, use the SAML2 tab in App Settings (not code). For passwordless sign-in, one-time codes, magic links and email verification, use [sign in with email](../fliplet-session.md#sign-in-with-email). For the full Session API reference, see [Session JS APIs](../fliplet-session).

## Prerequisites

- A Data Source containing user records with at least `Email` and `Password` columns
- Security rules configured on the Data Source (see [Data Source Security](../../Data-source-security))
- The `fliplet-datasources` dependency added to your app

## Email/Password Login

### Basic Login

Authenticate a user against a Data Source using `Fliplet.Session.authorize()`. This creates a server-side session that persists across page navigations.

```js
async function loginUser(email, password, dataSourceId) {
  try {
    const { session } = await Fliplet.Session.authorize({
      passport: 'dataSource',
      dataSourceId: dataSourceId,
      where: {
        Email: email,
        Password: password
      }
    });

    // session.entries.dataSource.data contains the matched user record
    // e.g., { Email: 'user@company.com', Name: 'Jane Smith', Role: 'Editor' }
    const user = session.entries.dataSource.data;

    console.log('Logged in as:', user.Email);

    return session;
  } catch (error) {
    // Common errors:
    // - "Unauthorized" — email or password does not match any record
    // - Network errors — device is offline
    console.error('Login failed:', error.message || error);
    throw error;
  }
}
```

**Parameters for `Fliplet.Session.authorize()`:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `passport` | String | Yes | Must be `'dataSource'` for email/password login |
| `dataSourceId` | Number | Yes | The ID of the Data Source containing user records |
| `where` | Object | Yes | Field-value pairs to match. Typically `{ Email, Password }` |

**Returns:** `Promise<{ session }>` — `session.entries.dataSource.data` is the matched user record.

**Errors:** Throws if credentials don't match or if the network request fails. The error does NOT reveal whether the email or password was wrong (security best practice).

### Login Screen Vue Component

A complete login screen as a Vue SFC for V3 apps:

```html
<template>
  <div class="login-screen">
    <div class="login-card">
      <h1>Sign In</h1>
      <form @submit.prevent="handleLogin">
        <div class="form-group">
          <label for="email">Email</label>
          <input
            id="email"
            v-model="email"
            type="email"
            required
            autocomplete="email"
            placeholder="you@company.com"
          />
        </div>
        <div class="form-group">
          <label for="password">Password</label>
          <input
            id="password"
            v-model="password"
            type="password"
            required
            autocomplete="current-password"
          />
        </div>
        <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
        <button type="submit" :disabled="isLoading">
          {{ isLoading ? 'Signing in...' : 'Sign In' }}
        </button>
      </form>
      <p class="forgot-link">
        <a href="#" @click.prevent="$router.push('/forgot-password')">Forgot password?</a>
      </p>
    </div>
  </div>
</template>

<script>
// Replace with the actual Data Source ID for your users table
var USERS_DATA_SOURCE_ID = 123456;

export default {
  data: function() {
    return {
      email: '',
      password: '',
      errorMessage: '',
      isLoading: false
    };
  },
  methods: {
    handleLogin: async function() {
      this.errorMessage = '';
      this.isLoading = true;

      try {
        await Fliplet.Session.authorize({
          passport: 'dataSource',
          dataSourceId: USERS_DATA_SOURCE_ID,
          where: {
            Email: this.email,
            Password: this.password
          }
        });

        // Login successful — navigate to the home screen
        this.$router.push('/home');
      } catch (error) {
        this.errorMessage = 'Invalid email or password. Please try again.';
      } finally {
        this.isLoading = false;
      }
    }
  }
};
</script>

<style scoped>
.login-screen {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  padding: 20px;
}
.login-card {
  width: 100%;
  max-width: 400px;
}
.form-group {
  margin-bottom: 16px;
}
.form-group label {
  display: block;
  margin-bottom: 4px;
  font-weight: 500;
}
.form-group input {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 16px;
}
.error-text {
  color: #dc3545;
  font-size: 14px;
}
button[type="submit"] {
  width: 100%;
  padding: 12px;
  background: #4A90D9;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 16px;
  cursor: pointer;
}
button[type="submit"]:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.forgot-link {
  text-align: center;
  margin-top: 16px;
}
</style>
```

## Session Check

Check whether the user is logged in. Use this in your App shell component or route guards to protect screens.

```js
async function isLoggedIn() {
  try {
    var session = await Fliplet.User.getCachedSession();

    // getCachedSession returns the locally cached session (works offline).
    // session.entries.dataSource exists if the user logged in via email/password.
    return !!(session && session.entries && session.entries.dataSource);
  } catch (error) {
    return false;
  }
}
```

`Fliplet.User.getCachedSession()` is fast and works offline because it reads from local storage. Use it for UI decisions (show/hide content). `Fliplet.Session.get()` requests the session but can fall back to a stored session on failure. When an access decision requires a fresh read that fails on request errors, use the [session read without stored-session fallback](../fliplet-session#read-the-session-without-a-stored-session-fallback).

### Get the Logged-In User's Data

```js
async function getCurrentUser() {
  var session = await Fliplet.User.getCachedSession();

  if (!session || !session.entries || !session.entries.dataSource) {
    return null; // Not logged in
  }

  // Returns all columns from the user's Data Source record
  // e.g., { Email: 'jane@company.com', Name: 'Jane Smith', Role: 'Editor' }
  return session.entries.dataSource.data;
}
```

## Logout

Clear the session and redirect to the login screen. Redirect via your router so the platform-correct history backend is used (History API on web, hash on native). If you redirect by hand instead of through a router, branch on `Fliplet.Router.isNative()` — `history.pushState` + `Fliplet.Router.getBasePath()` on web, `location.hash` on native. See [V3 Routing](routing) for the full contract.

```js
// Called from a component that has a router instance in scope.
async function logout(router) {
  await Fliplet.Session.logout('dataSource');

  router.push('/login');
}
```

If you don't have a router handy (e.g., a framework-agnostic helper), use the History API directly:

```js
async function logout() {
  await Fliplet.Session.logout('dataSource');

  history.pushState({}, '', Fliplet.Router.getBasePath() + '/login');
  // Trigger your router's re-render. In vanilla setups, dispatch a popstate.
  window.dispatchEvent(new PopStateEvent('popstate'));
}
```

`Fliplet.Session.logout('dataSource')` clears the dataSource passport. To log out from all passport types (dataSource, saml2, flipletLogin), call `Fliplet.Session.logout()` with no arguments.

## Protected Routes with Vue Router Guards

In V3 apps using Vue Router, protect routes by checking the session before navigation. This section assumes the router was built per the V3 routing contract (History API, base path from `Fliplet.Router.getBasePath()`, routes from `Fliplet.Router.getRouteManifest()`). See the [Vue Router 4 example](routing#vue-router-4-vue-3) in the V3 Routing doc — or the sibling examples for other frameworks — before wiring the guard below.

### In the App Shell (App.vue)

Add a `beforeEach` guard to the router in your boot template's `initVueApp()` function. This does NOT go inside an SFC file. It goes in the boot HTML:

```js
// Inside initVueApp(), after creating the router:
router.beforeEach(function(to, from, next) {
  // Define which routes are public (accessible without login)
  var publicRoutes = ['/login', '/forgot-password'];

  if (publicRoutes.indexOf(to.path) !== -1) {
    return next(); // Public route — allow
  }

  // Check session for protected routes
  Fliplet.User.getCachedSession().then(function(session) {
    if (session && session.entries && session.entries.dataSource) {
      next(); // Logged in — allow
    } else {
      next('/login'); // Not logged in — redirect to login
    }
  }).catch(function() {
    next('/login'); // Error checking session — redirect to login
  });
});
```

### Route Configuration

Define your routes so the login screen is accessible without authentication:

```js
routes: [
  { path: '/', redirect: '/home' },
  { path: '/login', name: 'Login', component: function() { return loadComponent(COMPONENT_FILES.Login); } },
  { path: '/forgot-password', name: 'ForgotPassword', component: function() { return loadComponent(COMPONENT_FILES.ForgotPassword); } },
  { path: '/home', name: 'Home', component: function() { return loadComponent(COMPONENT_FILES.Home); } },
  { path: '/settings', name: 'Settings', component: function() { return loadComponent(COMPONENT_FILES.Settings); } }
]
```

## Forgot Password

Password reset uses [sign in with email](../fliplet-session.md#sign-in-with-email). The user enters their email, Fliplet emails them a code, the code signs them in, and they choose a new password. The server generates, sends and checks the code.

**Never generate, send, store or compare sign-in, verification or reset codes in app code.** No random codes, no code columns, no codes sent with `Fliplet.Communicate`. Use sign in with email.

The flow is one screen with three steps:

1. `Fliplet.Session.sendSignInEmail({ dataSourceId, email })` — the server emails a 6-character code.
2. `Fliplet.Session.authorize({ passport: 'dataSource', dataSourceId, email, code })` — the server checks the code and signs the user in. From here the user is signed in, so leaving before step 3 keeps them signed in with their old password.
3. `Fliplet.Session.updateUserPassword({ newPassword, passwordColumn })` — the server saves the new password and signs the user out, so they go back to the login screen.

### Data source setup

The users data source needs a `validation.email` block. Set `passwordColumn` to the password column, which `updateUserPassword` writes to, and `expire` to the minutes the code works for (24 hours if it is not set). Leave `domain` and `domains` unset: with them, "Forgot password?" for an unknown address on a listed domain creates a row.

```json
{
  "validation": {
    "email": {
      "matchColumn": "Email",
      "toColumn": "Email",
      "passwordColumn": "Password",
      "expire": 10,
      "template": {
        "subject": "Reset your password for {{appName}}",
        "html": "<p>Your code to reset your password is <strong>{{code}}</strong>. It works for {{expireDescription}}.</p><p>Didn't ask to reset your password? You can ignore this email.</p>"
      }
    }
  }
}
```

Store passwords hashed: give the data source an `operations` hook with `"payload": { "Password": ["hash"] }` whose `runOn` includes `beforeQuery` (see [Data Source Hooks](../../Data-Source-Hooks.md)). The password login and `updateUserPassword` both hash through it.

For a password-only app, do not set `app.settings.signIn`, so the email carries the code only. A sign-in link would sign the user in on the login screen and skip the new-password step. See [when the email carries a link](../fliplet-session.md#when-the-email-carries-a-link).

An app that also offers sign in with email already has a `validation.email` block: add `passwordColumn` to it and keep its template and `expire`, which serve both. Its emails can carry a link, which signs the user in on the login screen, so that screen must take a user who asked for a reset on to the new-password step.

### Forgot Password Screen (Vue SFC)

```html
<template>
  <div class="forgot-password-screen">
    <div class="form-card">
      <h1>Reset Password</h1>

      <!-- Step 1: Enter email -->
      <div v-if="step === 'email'">
        <p>Enter your email address and we'll send you a code.</p>
        <form @submit.prevent="sendCode">
          <div class="form-group">
            <label for="reset-email">Email</label>
            <input id="reset-email" v-model="email" type="email" required autocomplete="email" />
          </div>
          <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
          <button type="submit" :disabled="isLoading">
            {{ isLoading ? 'Sending...' : 'Send Code' }}
          </button>
        </form>
      </div>

      <!-- Step 2: Enter code -->
      <div v-if="step === 'code'">
        <p>We've sent an email to {{ email }}. Enter the code from it.</p>
        <form @submit.prevent="verifyCode">
          <div class="form-group">
            <label for="code">Code</label>
            <input
              id="code"
              v-model="code"
              type="text"
              required
              inputmode="text"
              autocapitalize="characters"
              autocomplete="one-time-code"
              spellcheck="false"
            />
          </div>
          <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
          <button type="submit" :disabled="isLoading">
            {{ isLoading ? 'Checking...' : 'Continue' }}
          </button>
        </form>
        <p class="secondary-link">
          <a href="#" @click.prevent="sendCode">Resend the email</a>
        </p>
      </div>

      <!-- Step 3: New password -->
      <div v-if="step === 'password'">
        <p>Choose a new password.</p>
        <form @submit.prevent="savePassword">
          <div class="form-group">
            <label for="new-password">New Password</label>
            <input id="new-password" v-model="newPassword" type="password" required minlength="8" autocomplete="new-password" />
          </div>
          <div class="form-group">
            <label for="confirm-password">Confirm Password</label>
            <input id="confirm-password" v-model="confirmPassword" type="password" required minlength="8" autocomplete="new-password" />
          </div>
          <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
          <button type="submit" :disabled="isLoading">
            {{ isLoading ? 'Saving...' : 'Save Password' }}
          </button>
        </form>
      </div>

      <p class="back-link">
        <a href="#" @click.prevent="$router.push('/login')">Back to Sign In</a>
      </p>
    </div>
  </div>
</template>

<script>
var USERS_DATA_SOURCE_ID = 123456; // Replace with your Users data source ID
var PASSWORD_COLUMN = 'Password';  // The same column as validation.email.passwordColumn

// Fixed lines: never show the server's message or branch on its error type
var SEND_FAILED = "We couldn't send the email. Check the address and try again.";
var CODE_FAILED = "That code didn't work. Check it and try again, or resend the email.";
var SAVE_FAILED = "We couldn't save that password. Try a different one.";

export default {
  data: function() {
    return {
      step: 'email',
      email: '',
      code: '',
      newPassword: '',
      confirmPassword: '',
      errorMessage: '',
      isLoading: false
    };
  },
  methods: {
    sendCode: async function() {
      if (this.isLoading) return;

      this.errorMessage = '';
      this.isLoading = true;

      try {
        // Resolves whether or not the address has an account, so the screen
        // moves on either way. A new email replaces the previous code.
        await Fliplet.Session.sendSignInEmail({
          dataSourceId: USERS_DATA_SOURCE_ID,
          email: this.email.trim()
        });

        this.code = '';
        this.step = 'code';
      } catch (error) {
        this.errorMessage = SEND_FAILED;
      } finally {
        this.isLoading = false;
      }
    },
    verifyCode: async function() {
      this.errorMessage = '';
      this.isLoading = true;

      try {
        // Signs the user in with the code, so updateUserPassword can run
        await Fliplet.Session.authorize({
          passport: 'dataSource',
          dataSourceId: USERS_DATA_SOURCE_ID,
          email: this.email.trim(),
          code: this.code.trim()
        });

        this.step = 'password';
      } catch (error) {
        // Stay on this step: one typo must not cost a new email
        this.code = '';
        this.errorMessage = CODE_FAILED;
      } finally {
        this.isLoading = false;
      }
    },
    savePassword: async function() {
      this.errorMessage = '';

      if (this.newPassword !== this.confirmPassword) {
        this.errorMessage = 'Passwords do not match.';
        return;
      }

      if (this.newPassword.length < 8) {
        this.errorMessage = 'Password must be at least 8 characters.';
        return;
      }

      this.isLoading = true;

      try {
        // Saves the password and signs the user out
        await Fliplet.Session.updateUserPassword({
          newPassword: this.newPassword,
          passwordColumn: PASSWORD_COLUMN
        });

        // Back to the login screen to sign in with the new password
        this.$router.push('/login');
      } catch (error) {
        this.errorMessage = SAVE_FAILED;
      } finally {
        this.isLoading = false;
      }
    }
  }
};
</script>
```

**API Reference for the forgot-password flow:**

| Step | Client calls | Server does |
|---|---|---|
| Send code | `Fliplet.Session.sendSignInEmail({ dataSourceId, email })` | Answers 204 for every well-formed address. Emails a code to an address with an account; replaces any earlier code. |
| Check code | `Fliplet.Session.authorize({ passport: 'dataSource', dataSourceId, email, code })` | Checks the code (single use, `expire` minutes, 5 wrong tries) and signs the user in. |
| Save password | `Fliplet.Session.updateUserPassword({ newPassword, passwordColumn })` | Writes the password column through the data source's `beforeQuery` hooks, then signs the user out. |

See [codes, attempts and failures](../fliplet-session.md#codes-attempts-and-failures) and [rate limits](../fliplet-session.md#rate-limits) for the server's rules.

## Older calls: `sendValidation` and `validate`

<p class="warning"><strong>Older calls:</strong> <code>connection.sendValidation()</code> and <code>connection.validate()</code> are kept for existing apps that already use them. New apps use <a href="../fliplet-session#sign-in-with-email">sign in with email</a> for passwordless sign-in, email verification and password reset.</p>

Both are methods of a data source connection (`await Fliplet.DataSources.connect(id)`) and need the same `validation.email` block.

| Call | Input | Result |
|---|---|---|
| `connection.sendValidation(data)` | `{ type: 'email', where: { Email: '...' } }`, where the key is `validation.email.matchColumn` | Resolves (HTTP 204) once the server has emailed a code to the matching row. Rejects when no row matches. |
| `connection.validate(data)` | `{ type: 'email', where: { Email: '...', code: '...' } }` | Resolves with the matched row and signs the user in to the data source, then refreshes the cached session. |

Unlike sign in with email, these calls never send a link, reject an address with no matching row (so they tell a known address from an unknown one), and never cancel a code after wrong tries: failed codes are limited per account and per device instead.

## Patterns — DO and DON'T

```js
// DO: Use Fliplet.Session.authorize() for email/password login
await Fliplet.Session.authorize({ passport: 'dataSource', dataSourceId: id, where: { Email, Password } });

// DON'T: Store session tokens in localStorage
// localStorage is partitioned in cross-origin iframes (Studio preview).
// Fliplet.Session handles storage internally.

// DO: Use Fliplet.User.getCachedSession() for session checks (fast, works offline)
var session = await Fliplet.User.getCachedSession();

// DON'T: Use Fliplet.Session.get() for every session check
// Session.get() makes a network request. Use getCachedSession() for UI decisions.

// DO: Use Vue Router guards for protected routes (see above)
// DON'T: Check the session inside every component's mounted() hook

// DO: Use Fliplet.Session.logout('dataSource') for dataSource logouts
// DON'T: Clear cookies or localStorage manually — the SDK handles cleanup

// DO: Show generic "Invalid email or password" errors
// DON'T: Reveal whether the email or password was wrong separately

// DO: Use sign in with email for passwordless login, one-time codes, magic links and password reset
await Fliplet.Session.sendSignInEmail({ dataSourceId: id, email });
await Fliplet.Session.authorize({ passport: 'dataSource', dataSourceId: id, email, code });

// DON'T: Generate, send, store or compare sign-in, verification or reset codes in app code
// No Math.random() or crypto codes, no code columns, no codes sent with Fliplet.Communicate.

// DON'T: Use sendValidation() / validate() in new apps — they are older calls kept for existing apps
```

## Related

- [V3 Routing](routing) — base path, route manifest, `resolveRoute`, and post-login redirect pattern.
- [V3 App Bootstrap](app-bootstrap) — the three boot-HTML constraints every V3 app must satisfy.
- [Session JS APIs](../fliplet-session) — full session API reference
- [Login Component](../components/login) — V2 login component hooks
- [Sign in with email](../fliplet-session.md#sign-in-with-email) — passwordless sign-in with an emailed code or link
- [Data Source Security](../../Data-source-security) — security rules for user data sources
- [App Security](../../App-security) — app-level access control rules
