# Building, Running, and Developing

### Building

Windows 10 or 11 (x64) and Git for Windows are required. The client is built from a full clone of the Phobos repository, because the obfuscator is compiled in through cgo from `../src/phobos-obfuscator`. The build script will take care of downloading, verifying, and extracting the right versions of the various dependencies:

```text
C:\Projects> git clone https://github.com/Ground-Zerro/Phobos.git
C:\Projects> cd Phobos\windows
C:\Projects\Phobos\windows> build
```

The result is `phobos.exe` and `wg.exe` in `x86\`, `amd64\` and `arm64\`.

### Running

After you've built the application, run `amd64\phobos.exe` or `x86\phobos.exe` to install the manager service and show the UI.

```text
C:\Projects\Phobos\windows> amd64\phobos.exe
```

The WireGuardNT driver that Phobos embeds requires a valid Microsoft signature to load, so on a development machine you may benefit from first installing an official [WireGuard for Windows](https://www.wireguard.com/install/) release, which registers a Microsoft-signed driver, and then subsequently running your own phobos.exe. Alternatively, you can craft your own installer using the `quickinstall.bat` script.

### Optional: Localizing

To translate the Phobos UI to your language:

1. Upgrade `resources.rc` accordingly. Follow the pattern.

2. Make a new directory in `locales\` containing the language ID:

   ```text
   C:\Projects\Phobos\windows> mkdir locales\<langID>
   ```

3. Configure and run `build` to prepare initial `locales\<langID>\messages.gotext.json` file:

   ```text
   C:\Projects\Phobos\windows> set GoGenerate=yes
   C:\Projects\Phobos\windows> build
   C:\Projects\Phobos\windows> copy locales\<langID>\out.gotext.json locales\<langID>\messages.gotext.json
   ```

4. Translate `locales\<langID>\messages.gotext.json`. See other language message files how to translate messages and how to tackle plural. Translations inherited from WireGuard for Windows are kept in place; new Phobos strings need to be filled in by hand.

5. Run `build` from the step 3 again, and test.

6. Repeat from step 4.

### Optional: Creating the Installer

The installer build script will take care of downloading, verifying, and extracting the right versions of the various dependencies. It packs the files produced by `build`, so run `build` first:

```text
C:\Projects\Phobos\windows> cd installer
C:\Projects\Phobos\windows\installer> build
```

The result is `dist\phobos-<arch>-<version>.msi` for x86, amd64 and arm64.

### Optional: Signing Binaries

Add a file called `sign.bat` in the `windows` directory with these contents, or similar:

```text
set SigningProvider=/sha1 1b3afa5e2a76bb51f00020002dccadb165689c33
set TimestampServer=http://timestamp.digicert.com
```

After, run the above `build` commands as usual, from a shell that has [`signtool.exe`](https://docs.microsoft.com/en-us/windows/desktop/SecCrypto/signtool) in its `PATH`, such as the Visual Studio 2017 command prompt.

### Alternative: Building from Linux

This builds `phobos.exe` only, without `wg.exe` and the installer. You must first have [llvm-mingw](https://github.com/mstorsjo/llvm-mingw) in your `PATH` (the MinGW packages of most distributions have no arm64 compiler), as well as `make`, `curl` and `bsdtar`. The Makefile downloads Go, WireGuardNT and Wintun itself:

```text
$ git clone https://github.com/Ground-Zerro/Phobos.git
$ cd Phobos/windows
$ make
```

You can deploy the 64-bit build to an SSH host specified by the `DEPLOYMENT_HOST` environment variable (default "winvm") to the remote directory specified by the `DEPLOYMENT_PATH` environment variable (default "Desktop") by using the `deploy` target:

```text
$ make deploy
```

### [`wg(8)`](https://git.zx2c4.com/wireguard-tools/about/src/man/wg.8) Support for Windows

The command line utility [`wg(8)`](https://git.zx2c4.com/wireguard-tools/about/src/man/wg.8) works well on Windows. Being a Unix-centric project, it compiles with a Makefile and MingW:

```text
$ git clone https://git.zx2c4.com/wireguard-tools
$ PLATFORM=windows make -C wireguard-tools/src
$ stat wireguard-tools/src/wg.exe
```

It interacts with tunnels run by the main Phobos program.

When building on Windows, the aforementioned `build.bat` script takes care of building this.
