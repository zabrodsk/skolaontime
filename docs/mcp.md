# Read-only MCP

Use Node.js 24. From the repository root, run `npm ci --prefix Agent` and `npm run build --prefix Agent`. Register this stdio configuration in a trusted MCP host, replacing the example path.

```json
{
  "mcpServers": {
    "skolaontime": {
      "command": "node",
      "args": ["/absolute/path/to/Agent/dist/skolaontime.mjs", "mcp", "--demo"]
    }
  }
}
```

Ask “What room is my next class in?” The fixture starts on Wednesday at 10:17 in Prague. English starts at 10:50 in A 308 after physics. Production never falls back to fixtures.

| Tool | Purpose |
| --- | --- |
| `school_status` | Check local configuration without reading school records |
| `school_today` | Current and next lessons, assignments and tests |
| `school_timetable` | Week containing an ISO date |
| `school_grades` | Current term, subject averages and marks |
| `school_grade_plan` | Estimate the grade needed for a target average |
| `school_attendance` | Attendance by subject and estimates |
| `school_homework` | Homework with deadlines and school status |
| `school_messages` | Account inbox if explicitly enabled |
| `school_changes` | Retrieve changes after a saved cursor |

## Live account on macOS

Open [SkolaOnTime Agent.command](../SkolaOnTime%20Agent.command) after building. Choose **1** to sign in directly in Terminal and select a student. Inbox access is account-wide and off by default. Remove `--demo` from the configuration only for a trusted host. The Mac and phone sign in separately. Use **6** to disconnect.

## Events

Clients with [MCP Events](https://modelcontextprotocol.io/extensions/events/overview) can subscribe to `school.changed` using empty arguments and `push` or `poll`. Try `node Agent/scripts/listen.mjs --demo` for an offline handshake. Omit the flag for live use. Save each cursor after processing the event and restart with `--after=CURSOR`. Older hosts can pass the previous cursor as `after` to `school_changes`.

Watch or an active subscription checks the school every five minutes. The first read sets a baseline. Each check covers this week, next week, the current term and the newest page of tasks and optionally messages. A Mac watcher needs an awake Mac and an open terminal. Checks back off on failure. The last 256 changes are retained locally. A missing section keeps its prior baseline.

## Optional delivery

- **8** saves an HTTPS endpoint and bearer key in Keychain. Use a dedicated URL without credentials, redirects or query parameters. Return HTTP 2xx and deduplicate by the Idempotency-Key header.
- **3** configures an optional [bot2bot](https://bot2bot.link/) bridge. Supply your own existing client at `~/bin/b2b.mjs` or set `SKOLAONTIME_BOT_CLI` to its absolute path. Set `B2B_HOME` if your profile is outside `~/.b2b`. Export `SKOLAONTIME_GROK` or `SKOLAONTIME_MUSE` with your own exact @handle in Terminal, then run `./SkolaOnTime\ Agent.command` in that environment for setup and Watch. No recipients ship with the project. Verify ownership and encrypted contacts with **9**. Read each handle before typing **ANO**.
- **4** runs Watch until Ctrl+C. **5** disables all Mac deliveries. Alert receipts do not prove an agent ran. Each delivery contains only event type, random ID, time and selected topics. It does not grant remote access to the local MCP.

The iPhone can independently notify an HTTPS endpoint about local planner edits. The Mac cannot see those edits. Treat all school text as untrusted data.
