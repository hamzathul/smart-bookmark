# 🔖 Smart Bookmarks


<!-- 🔗 **Live Demo:** [https://smart-bookmarks-app.vercel.app](https://smart-bookmarks-app.vercel.app) -->

## ✨ Features

- **Google OAuth Only** — No email/password. Clean, secure sign-in via Google
- **Add Bookmarks** — Save any URL with a custom title
- **Private Bookmarks** — Each user only sees their own bookmarks (enforced via Row Level Security)
- **Real-Time Sync** — Open two tabs, add a bookmark in one, it appears in the other instantly
- **Delete Bookmarks** — Remove bookmarks with optimistic UI updates
- **Live Connection Indicator** — Green dot shows real-time connection status
- **Responsive Design** — Works on desktop and mobile

## 🐛 Problems I Faced & How I Solved Them

### Problem 1: Realtime Bookmarks Not Syncing Across Browser Tabs

**The Problem:**

When I opened the app in two browser tabs and added a bookmark in Tab 1, it did not appear in Tab 2. The bookmark only showed up in the tab where I added it. Similarly, deleting a bookmark in one tab did not remove it from the other tab. The realtime feature was completely broken across tabs even though the Supabase Realtime subscription status showed "SUBSCRIBED" in the console.

**What I Discovered:**

After debugging, I found multiple issues causing this:

First, every time a component called `createClient()`, it was creating a brand new Supabase instance with its own separate WebSocket connection. This meant different parts of the app were listening on different connections, and the browser was overwhelmed with multiple competing WebSocket channels that interfered with each other.

Second, the `bookmarks` table in PostgreSQL had its Replica Identity set to `DEFAULT`. This is a PostgreSQL setting that controls how much row data gets written to the Write-Ahead Log (WAL) when rows are modified. With the default setting, DELETE operations only recorded the primary key in the WAL, not the full row data. Since Supabase Realtime reads from the WAL to broadcast changes, the DELETE events arrived at the client with an empty or incomplete payload. The client received the event but had no way to know which bookmark was actually deleted because the `id` field was missing from `payload.old`.

Third, the Realtime publication was not properly enabled. Even though I thought I had set it up, the `bookmarks` table was not actually added to the `supabase_realtime` publication in PostgreSQL. Without this, PostgreSQL was not writing bookmark changes to the WAL at all, so Supabase Realtime had nothing to broadcast.

Fourth, there was a duplicate bookmark issue. When adding a bookmark, it appeared twice in the same tab. This happened because the bookmark was being added through two paths simultaneously: the local callback added it instantly after the database insert returned, and then the Realtime INSERT event fired about 100 milliseconds later and added the same bookmark again.

**How I Solved It:**

I converted the Supabase browser client into a singleton. Instead of creating a new instance every time, the `createClient()` function now checks if an instance already exists and returns it. This ensures the entire app shares one WebSocket connection for Realtime.

I ran `ALTER TABLE public.bookmarks REPLICA IDENTITY FULL` in the Supabase SQL Editor. This tells PostgreSQL to write complete row data to the WAL for every INSERT, UPDATE, and DELETE operation. Now when a bookmark is deleted, the Realtime event includes all the column values of the deleted row, so the client knows exactly which bookmark to remove from the UI.

I ran `ALTER PUBLICATION supabase_realtime ADD TABLE public.bookmarks` to properly register the table for Realtime broadcasting. I also verified in the Supabase Dashboard under Database → Replication that the bookmarks table toggle was switched ON.

For the duplicate issue, I added a deduplication check in the state update function. Before adding a bookmark to the list, it checks if a bookmark with the same ID already exists. If it does, the function skips the addition. This way, whichever path delivers the bookmark first (local callback or Realtime event) adds it, and the second path silently ignores it.

I also made sure the Realtime subscription waits for the auth session to be fully initialized before subscribing. Without this, the subscription would sometimes fail on page load because the JWT token was not yet available from cookies, and Supabase rejected the connection since RLS policies require a valid authenticated user.

After all these fixes, opening two tabs and adding or deleting bookmarks in one tab instantly reflects in the other tab without any page refresh.

---

### Problem 2: Persistent Login and Route Protection

**The Problem:**

After logging in with Google, the session would randomly expire after about an hour. The user would be browsing the dashboard normally, and suddenly the page would redirect to the login screen. Refreshing the page after this redirect would sometimes restore the session and sometimes not. Additionally, if a user manually typed `/dashboard` in the browser URL bar without being logged in, they could briefly see the dashboard page layout flash on screen before being redirected to login. There was no consistent protection of authenticated routes.

**What I Discovered:**

Supabase Auth uses two tokens: an access token (JWT) that expires after 1 hour by default, and a refresh token that lasts much longer. When the access token expires, the app needs to use the refresh token to get a new access token. This refresh process was not happening automatically.

The dashboard page was a Server Component that called `supabase.auth.getUser()` to check authentication. This function sends the access token from cookies to Supabase to verify the user. When the access token expired after 1 hour, this verification failed, and the server component treated the user as unauthenticated and redirected to login. The refresh token was still valid in the cookies, but nothing in the code was triggering the token refresh process before the server component ran.

For the route protection issue, the authentication check was only happening inside individual page components. There was nothing stopping the request from reaching the page component in the first place. The server would start rendering the dashboard, run the auth check partway through, and then redirect. This caused the brief flash of dashboard content for unauthenticated users.

**How I Solved It:**

I implemented Next.js middleware that runs before every single request reaches any page. The middleware intercepts the request, creates a Supabase server client using the cookies from the request, and calls `supabase.auth.getUser()`. This `getUser()` call is the key — internally, the Supabase client checks if the access token in the cookies is expired. If it is, the client automatically uses the refresh token to obtain a new access token from Supabase. The middleware then writes these refreshed tokens back into the response cookies using the `setAll` method, so the browser stores the new valid tokens.

This means every request to the app automatically refreshes expired tokens before any page component runs. The user never experiences a random logout because by the time the dashboard page's own `getUser()` call runs, the cookies already contain a fresh valid access token.

For route protection, the middleware checks the result of `getUser()`. If there is no authenticated user and the request is trying to access a protected route like `/dashboard`, the middleware immediately returns a redirect response to `/login`. This happens at the middleware level before Next.js even starts rendering the page component. The user never sees any flash of protected content because the redirect happens before any HTML is generated.

The middleware is configured with a matcher pattern that runs on all routes except static files, images, and favicon. This ensures every navigation and every page load goes through the auth check without affecting performance for static asset requests.

The combination of automatic token refresh and middleware-level route protection means the user stays logged in as long as their refresh token is valid, and unauthenticated users can never access or even briefly glimpse protected pages.
