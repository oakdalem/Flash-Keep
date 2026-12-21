# SafeSync Storage

Baykeep: an iPhone app that backs up files and photos, encrypted, to USB drives plugged in by cable. Each drive keeps its own full copy, 10 older versions of every file, and a 90-day trash.

What it does today:

- Backs up to one drive per run: new data added, changed data rewritten, unchanged data skipped.
- Encrypts files (AES-256-GCM) with a recovery key you can write down; chosen files or folders can be left readable.
- Recognises the same photo wherever it came from, and never writes over a file it finds on a drive.
- Trash on the drive: deletions in the app or in Photos move the drive's copy to the trash; it can be deleted for good only by hand after 90 days.
- Two iPhones can share the same drives: files from the other phone can be added to this one, and files the other phone deleted wait for a Keep or Remove choice.
- Restore single files, older copies, or everything in bulk onto a new phone.
- An Android version that shares the same drives is planned, not started.

Installed without a paid Apple Developer membership: from `expo/`, run `bun install`, then `npx expo run:ios --device --configuration Release` (free Apple Account, repeat every 7 days).

Continuing development (people or AI agents): start with [docs/HANDOFF.md](docs/HANDOFF.md), then `AGENTS.md` and `roadmap.md`.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/492d3263-2778-48d0-9cc6-1a9ad5686c2e).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
