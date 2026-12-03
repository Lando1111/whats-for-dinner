# App Build Playbook

Working agreement for this project: Claude acts as senior developer, chooses the build approach for each app, and states which part of Claude handles each component. Builds are for personal use on Android, worked on in small chunks when usage credits allow.

Standing instruction: whenever a tool or connector would help a build, and it is free to use and safe to connect, Claude recommends it at that point.

## 1. Choose the build approach first

| Approach | Use when | Where it's built | How it reaches the phone |
|---|---|---|---|
| **PWA (default)** — HTML/CSS/JS web app that installs like an app | Trackers, lists, calculators, timers, flashcards, logs, planners. Most personal apps. | Claude Code session in this project, code kept in a GitHub repo | Hosted free on GitHub Pages → open in Chrome on Android → Install / Add to Home screen. Works offline; data stored on the phone (IndexedDB). |
| **Quick prototype** — single HTML artifact | Testing an idea before committing to it | Published as a Claude artifact | Opened from the Claude app. Not for data you care about: artifact storage can be lost. |
| **Native (Kotlin + Jetpack Compose)** | Only when the app needs home-screen widgets, exact-time alarms or reliable scheduled notifications, background work, or deep hardware/OS access | Android Studio on Mitch's computer, with Claude working through the desktop app link | APK built locally and sideloaded |

Rule: start as a PWA unless a requirement above forces native. Moving to native later is possible; it is much more expensive to go the other way.

## 2. Which part of Claude does what

| Component | Claude tool | Notes |
|---|---|---|
| Idea, requirements, scope | Chat in this project | Output is a spec doc |
| Spec / decisions log | `docs/spec.md` in the app's repo | Every thread starts by reading it, so nothing is re-derived |
| User flow / screen map | Whiteboard artifact (or inline diagram for small apps) | Agree the screens before designing them |
| Visual identity across all apps | Design System artifact (made once: Hearth) | Colours, type, spacing, components. Reused by every app for consistency |
| Screen mockups | Design artifact | Iterate here, not in code; changing a mockup is far cheaper than changing code |
| App icon | Design artifact or Canva (connected) | Export PNG at 512×512 plus maskable version |
| Code | Claude Code thread, GitHub repo | Small vertical slices per thread |
| Charts inside an app | dataviz skill guidance | Keeps charts consistent and readable on a phone |
| Testing | Headless browser at phone width, then the real phone | Check offline mode and data persistence on the phone |

## 3. Build stages for each app

1. **Brief** — what problem, who, must-have vs nice-to-have. → spec doc
2. **Approach** — PWA / prototype / native, with reason. → spec doc
3. **Flow** — screens and navigation. → Whiteboard
4. **Design** — mockups using the shared Design System. → Design artifact
5. **Build** — slice by slice: data model → core screen → secondary screens → settings/export → offline/install. → code
6. **Ship** — deploy, install on phone, smoke test.
7. **Iterate** — log changes and bugs in the spec doc.

## 4. Credit-saving rules

- One spec doc per app; each thread starts with "read the spec, do slice Y".
- One slice per thread. Finish it, commit it, record status in the spec.
- One thread at a time unless Mitch asks for parallel work (each thread is a full session and uses the plan).
- Design before code to avoid rework.
- Targeted edits, not whole-file rewrites.
- Use a lighter model for routine coding and small fixes; save the strongest model for architecture decisions and stubborn bugs.
- Every data app gets an export/import (JSON) feature early, so data survives any rebuild or phone change.

## 5. Tools and connections

| Tool | Cost | Status | Needed for |
|---|---|---|---|
| GitHub + Claude GitHub App | Free | Connected (Lando1111) | Code, pushes, GitHub Pages hosting |
| GitHub Pages | Free | Live for WFD | Hosting each PWA so it can be installed |
| Supabase | Free plan | Connected (WFD project, Sydney) | Sync and sharing between phones |
| Chrome on Android | Free | On phone | Installing PWAs to the home screen |
| Canva | — | Connected | App icons, optional |
| Android Studio | Free | Only if an app goes native | Building APKs on Mitch's computer |

Not recommended: Figma (duplicates the Design canvas already available).

## 6. Shared foundations

- Design System: Hearth — https://claude.ai/artifact/8tVu3iJZzV7tYLPXJP8t9p
- GitHub: linked
- Supabase: linked (WFD)
