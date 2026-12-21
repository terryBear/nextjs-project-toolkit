---
name: frontend
description: "Develop Next.js App Router pages and React components using the local design system and project data conventions."
---

# frontend

Identify the owning app, installed Next.js version, route layout, CSS entry and components.json. Follow installed docs for version-sensitive APIs. For a shared primitive use the UI package and its exports. Keep features and page composition in the app. Check local tokens and components before adding a dependency.

Default to server rendering. Keep client boundaries around interaction, browser APIs and local state. Pass serializable props and compose slots instead of accumulating mode flags. Fetch independent data concurrently. Use Suspense at meaningful boundaries. Keep personalized data out of shared caches. Name the invalidation event for every cache. Handle errors in the owning route and expose pending form state.

Keep filters and shareable navigation in URLs. Reuse the project's query keys, mutation invalidation and store selectors. Prefer local state for isolated controls. Do not introduce a second state library. Avoid effect-driven derived state. Check client bundle imports and lazy-load expensive optional editors or charts.

Use semantic tokens, responsive srcsets, intrinsic image dimensions, meaningful metadata and stable layout. Check hydration and network errors in the browser. Cover loading, failure, empty and long-content states with existing fixtures or stories. Run the component and affected journey tests, then follow ui-ux-accessibility and capture-evidence.
