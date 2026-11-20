# data/

Generated on each PC and not kept in the repository:

- `collected.js` – output of the local collector (`collector\collect.ps1`): company newsrooms and news feeds. The dashboard loads it if present.
- `outbox/`, `outbox.json` – emails waiting to be sent (Power Automate or classic Outlook).
- `sent-log.json`, `sent-log.js` – results of the classic Outlook sender.

Run the collector once after cloning:

```powershell
powershell -ExecutionPolicy Bypass -File collector\collect.ps1
```
