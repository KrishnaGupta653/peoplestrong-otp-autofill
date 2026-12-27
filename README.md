# PeopleStrong OTP Autofill

A Chrome extension that fills your PeopleStrong login OTP from Gmail, so you don't have to switch tabs and copy the code.

When the OTP field appears on `elevate.peoplestrong.com`, the extension waits for the OTP email in your Gmail and fills in the code. You check it and click **Login** yourself.

> Unofficial project. Not affiliated with or endorsed by PeopleStrong or Google. If you use it with a work account, check that your company allows it.

## Features

- **Automatic:** starts when the OTP field appears; no click needed.
- **Works in the background:** the Gmail tab can be in another window or asleep.
- **Several Gmail accounts:** choose the right one once and it is remembered.
- **Careful about codes:** ignores old emails and never automatically fills the same code twice.
- **Out of the way:** drag the panel anywhere, or close it to a small button. Autofill keeps working.
- **Private:** no external servers, analytics or passwords.

## Install

You need desktop Chrome 120 or later.

1. On this page, click **Code → Download ZIP** and extract it, or clone the repository:
   ```sh
   git clone https://github.com/KrishnaGupta653/peoplestrong-otp-autofill.git
   ```
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the inner `peoplestrong-otp-extension` folder, the one that contains `manifest.json`.
4. Reload your PeopleStrong tab.

Keep the folder where it is; Chrome runs the extension from there. To update, replace the files, click ↻ on the extension's card and reload PeopleStrong.

## Use

1. Keep Gmail open and signed in, in the same Chrome profile as PeopleStrong.
2. Log in to PeopleStrong as usual until it asks for the OTP.
3. Wait for the code to fill, check it and click **Login**.

| Button | What it does |
|---|---|
| **Wait for new OTP** | Starts waiting again, for example after Stop or after 5 minutes without an email |
| **Use last OTP** | Fills the newest OTP email from the last 5 minutes, even if that code was already filled |
| **Stop** | Stops waiting |
| **×** | Closes the panel to a small **OTP** button |

**Incognito:** turn on **Allow in Incognito** in the extension's details, and open both Gmail and PeopleStrong in Incognito.

## How it works

1. **Fast check:** about once a second while waiting, the extension reads Gmail's own feed of unread inbox emails and looks for the PeopleStrong OTP email.
2. **Backup:** if Gmail refuses the feed or no code is found within 5 seconds, it opens a search for the OTP email in your Gmail tab and reads the code from the results. It opens the email only if the preview does not show the code, which marks that email as read.

Waiting stops when the code is filled, when you press **Stop**, when either tab is closed, or after 5 minutes. The extension never sends or deletes email and never clicks Login.

## Permissions and privacy

| Permission | Why it is needed |
|---|---|
| `mail.google.com` | Find the OTP email |
| `elevate.peoplestrong.com` | Fill in the OTP field |
| `storage` | Remember the panel position and chosen Gmail account |
| `scripting` | Read Gmail tabs that were open before the extension was installed |
| `alarms` | Clear expired codes |

- Everything runs in your browser. Nothing is sent anywhere except the normal requests to Gmail.
- The current and last filled codes are kept in memory only, until Chrome closes. Codes are never logged.
- Saved on your computer: the panel position, whether it is closed, and the chosen Gmail address.
- The fast check downloads Gmail's list of unread emails (subjects and previews) and uses only the PeopleStrong OTP email from it.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Gmail is not open" | Open Gmail in the same profile and return to PeopleStrong |
| "Choose the Gmail that receives your OTP" | Pick the account in the panel; you only do this once |
| "Clear the OTP box and it will fill in" | Delete the value already in the OTP field |
| "Gmail tab is asleep" | Click the Gmail tab once |
| Nothing happens after an update | Click ↻ on the extension's card and reload PeopleStrong |
| It feels slow | The panel shows how long the email took and how long the extension took. The extension cannot speed up email delivery |

## Limitations

- It recognises one email format: subject `PeopleStrong Login OTP`, containing `Use verification code 123456 for PeopleStrong authentication`. If your company's email differs, it will not be found.
- The backup needs desktop Gmail in English, and can break if Google changes Gmail's page.
- Emails are matched by subject and wording, not by verifying the sender. Always check the code before you log in.
- Only `elevate.peoplestrong.com` is supported.

## Development

Plain JavaScript with no dependencies or build step.

```
peoplestrong-otp-extension/
  manifest.json      Extension settings and permissions
  background.js      Watches Gmail's feed and passes on the code
  gmail.js           Backup reader inside the Gmail tab
  peoplestrong.js    Panel and autofill
  core.js            Email parsing and age checks
tests/               Tests with simulated pages
```

Run the tests from the main folder with Node.js:

```sh
node tests/extension.cjs
node tests/reader.cjs
node tests/speed.cjs
```
