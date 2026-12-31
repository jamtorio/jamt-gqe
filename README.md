# Quiz sheet
An offline quiz app for phones and computers. No tracking and no server of its own.

There are no questions in this repository. Load them from a file on each device.
**Never upload a round file (`GQE_Round_….json`) or a backup here.** The repository is public.

## Set up
1. Upload these files to a public repository. Turn on **Settings > Pages** for the `main` branch.
2. Open the web address on each device, add the app to the home screen, and open it from there.
3. In the app, open **Files** and tap **Load round file**.

## Sync (optional)
1. On GitHub, create a fine-grained personal access token. Under account permissions, set **Gists** to **Read and write**. Nothing else is needed.
2. In the app, open **Files**, paste the token and tap **Turn on sync**. Do the first device, then the others.

Marks, picture flags, sub-domain changes, card picks and export history are kept in a secret gist. Questions and typed answers are never sent. If two devices marked the same question, the later mark wins.

A secret gist is unlisted, not private: anyone with its link can read the marks. The token stays on each device. If you lose a device, delete the token on GitHub.

Turning sync off keeps your marks. To erase the synced copy, delete the gist called "Quiz sheet sync" on GitHub.

## Update
Replace the files here, then close and reopen the app twice on each device. Your answers stay.
If you change the code yourself, also raise the number in `V` at the top of `sw.js`.

## Fonts
Literata and Atkinson Hyperlegible Next, both under the SIL Open Font License (`font-licenses.txt`). If a font file is missing, the app uses the device's own fonts.

## Keys
- Answering: **Enter** next question, **Shift+Enter** previous, **Ctrl+Enter** check the page.
- Marking: **1** solid, **2** educated guess, **3** lucky stab, **4** almost had it, **5** missed. **↑ ↓** move, **C** card it, **D** change the sub-domain, **P** picture needed, **Enter** finish the page.
