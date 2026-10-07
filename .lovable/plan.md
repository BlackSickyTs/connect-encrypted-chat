# Unread messages and read receipts

## What will change
- Add private per-user read receipts for messages, protected so only the reader and original sender can access them.
- Add unread totals for direct chats, groups, and server channels.
- Mark incoming messages read when the conversation is open and visible.
- Show an unread-number badge beside each chat or channel and on its server icon.
- Show two gray ticks on sent messages until all intended recipients have read them, then show two blue ticks.
- Keep message bodies and attachments end-to-end encrypted; receipts contain only message/user IDs and a timestamp.

## Technical details
- Add a `message_receipts` table with grants, row-level security, indexes, realtime, and authenticated RPCs for marking reads and loading unread counts.
- Subscribe to message and receipt changes so badges and ticks update live.
- Treat a group or channel message as read only when every other current member has a receipt.
- Verify the database migration, application build, and signed-in chat flow at desktop and mobile widths.
