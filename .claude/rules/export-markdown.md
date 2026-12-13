---
paths:
  - "web/exportmd.ts"
  - "web/exportmd.test.ts"
  - "web/Chat.tsx"
  - "web/App.tsx"
  - "web/dialogs.tsx"
---

Export an open task's chat as a `.md` file (`web/exportmd.ts`, tested in `web/exportmd.test.ts`):
- Trigger: `HeadMenu` (`⋯`) in `web/Chat.tsx`, `M` key and ⌘K `"Export as Markdown"` in `web/App.tsx`, listed under `#This task` in `?` help (`web/dialogs.tsx`).
- Content: title (`#`), folder (`Folder:`), person messages (quotes, attachments, picked elements cleaned up; duplicate pick replies omitted), agent replies (citations formatted cleanly, consecutive replies coalesced across tool runs), question/stack cards with picked options and notes, done summaries with todos and picked next steps, and errors. Hidden (`rewound`, `cancelled`, `replaced`) events and tool/command/status/orchestrator/activity/compact/slash noise are left out.
