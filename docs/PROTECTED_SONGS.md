# Make protected songs play

Some songs on SoundCloud are protected (DRM). They only play in an app that carries a signature
from Castlabs, who make the browser engine Howl uses. The signature is free, but it needs an account
in your name, so this part is yours to do. Everything else plays without it.

You need Python 3 from https://www.python.org/downloads/ (tick **Add python.exe to PATH**).

1. Install Castlabs' signing tool:

   ```powershell
   py -m pip install --upgrade castlabs-evs
   ```

2. Make your account. It asks for a name, an email and a password, and emails you a code. Type them
   only into that window.

   ```powershell
   py -m castlabs_evs.account signup
   ```

3. Close Howl, then sign it. Put the folder that holds `Howl.exe` between the quotes:

   ```powershell
   py -m castlabs_evs.vmp sign-pkg "C:\path\to\win-unpacked"
   ```

4. Check it:

   ```powershell
   py -m castlabs_evs.vmp verify-pkg "C:\path\to\win-unpacked"
   ```

Every new build of Howl has to be signed again (steps 3 and 4). If it says you are signed out, run
`py -m castlabs_evs.account reauth` first.

`npm run dist:win` signs by itself once steps 1 and 2 are done (scripts/vmp-sign.js).
