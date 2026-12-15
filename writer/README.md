# Frappe Writer · 康复病历嵌入版

This independent sandboxed application adapts Frappe Suite Writer's CoreEditor.vue
and Writer extensions at b0219ca2431bbb76c3d526ddd211681210e86e9c.
Copyright Frappe Technologies Pvt. Ltd. and contributors. GNU AGPL version 3.
The Frappe UI Editor, Vue and Tiptap dependencies retain their own licenses.

2026-12-15. The embedded edition replaces Drive, comments, file uploads, browser
persistence and collaboration with an in-memory MessagePort, a Chinese toolbar
and host-managed clinical data. Writer extensions for paragraphs, list joining,
style cleaning and copy handling are included. The upstream template shortcuts
are removed from core-editor.js. Source and license are available inside Writer.

To build, reconstruct the files in this directory from the downloaded JSON map
of path to UTF-8 content. Use Node.js 22.12 or newer, npm ci, then npm run build.
The result is ../public/physician-writer.js. Use in a sandboxed iframe with
allow-scripts and allow-downloads only. The parent sends a dedicated MessagePort
and initial HTML on load. No patient data is embedded in the download.
