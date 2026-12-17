# StreamSphere (Project 14) — Local Edition (No Docker Required)

A full-stack **OTT Video Content, Playback Entitlements & Subscription Platform** built with **Node.js**, **HTML/CSS/JS**, and a **Python FastAPI Analytics Service**.

> Runs out-of-the-box with zero external npm installs and **no Docker required**.

## Features Implemented
- **Authentication & RBAC:** Sign Up, Login, Logout, PBKDF2 password hashing, HMAC-signed session tokens, and 5 roles (`viewer`, `editor`, `ops`, `support`, `admin`).
- **Catalog & Discovery:** Search, genre/category filter, access-tier filter (`Free`, `Standard`, `Premium`), detail view, and featured hero banner.
- **Secure Playback Engine:**
  - Short-lived signed playback tokens (`PLAYBACK_TOKEN_TTL_SECONDS`)
  - **Server-side entitlement verification** (expired subscribers cannot replay old playback links)
  - Concurrent device limit enforcement per subscription plan
  - Watch progress sync & resume watching
- **Playlists:** Create playlists, add/remove titles, delete playlists.
- **Subscriptions & Billing Sandbox:** Switch between `Free`, `Standard`, and `Premium` plans, cancel or simulate expiry to test playback blocking.
- **Content Studio & Transcoding Queue:** Upload/add new video metadata, create retry-safe **idempotent** transcoding jobs, retry failed jobs.
- **Active Devices & Audit Logs:** Inspect active playback sessions, revoke devices, and view security/activity audit logs.
- **Python Analytics Service:** FastAPI-based recommendation & viewing analytics microservice in `python-analytics/main.py`.

## Quick Start (Windows / Mac / Linux)
1. Extract `StreamSphere.zip`.
2. Open terminal inside the `StreamSphere` folder.
3. Start the app:
   ```bash
   npm start
   ```
4. Open your browser at: **http://localhost:4000**

## Demo Login Accounts
| Role | Email | Password |
|---|---|---|
| Admin | `admin@streamsphere.local` | `Admin@123` |
| Viewer (Premium) | `viewer@streamsphere.local` | `Viewer@123` |

You can also create your own account directly from the **Create Account** tab.

## Optional: Run Python Analytics Service
```bash
cd python-analytics
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
