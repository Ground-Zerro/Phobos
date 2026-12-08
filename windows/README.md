# Phobos for Windows

Клиент Phobos для Windows: WireGuard-туннель с обфускацией (`wg-obfuscator`), где трафик
маскируется под STUN/RTP или идёт через обфусцированный SOCKS5. Ядро WireGuard —
kernel-драйвер [WireGuardNT](https://git.zx2c4.com/wireguard-nt/about/), SOCKS5-режим работает
через Wintun и собственный сетевой стек.

Форк [WireGuard for Windows](https://git.zx2c4.com/wireguard-windows/about/).

## Сборка

Клиент собирается только из полного клона репозитория Phobos: обфускатор подключается
через cgo из исходников `../src/phobos-obfuscator`.

### На Windows

Нужны Windows 10 или 11 (x64) и Git for Windows.

```bat
git clone https://github.com/Ground-Zerro/Phobos.git
cd Phobos\windows
build
cd installer
build
```

При первом запуске `build.bat` скачивает в `.deps` Go, llvm-mingw, make, wireguard-tools,
WireGuardNT и Wintun, сверяя каждый архив по SHA-256, и собирает `phobos.exe` и `wg.exe`
для x86, amd64 и arm64. `installer\build.bat` скачивает WiX и упаковывает уже собранные файлы
в MSI, поэтому запускается вторым. Результат: `<арх>\phobos.exe`, `<арх>\wg.exe` и
`installer\dist\phobos-<арх>-<версия>.msi`.

Подпись бинарников и локализация описаны в [`docs/buildrun.md`](docs/buildrun.md).

### На Linux

Так собирается только `phobos.exe`, без `wg.exe` и MSI. Нужны
[llvm-mingw](https://github.com/mstorsjo/llvm-mingw) в `PATH`, `make`, `curl` и `bsdtar`:

```bash
cd Phobos/windows
make
```

`Makefile` скачивает Go, WireGuardNT и Wintun и собирает `amd64/phobos.exe`,
`x86/phobos.exe` и `arm64/phobos.exe`.

Иконки лежат в `ui/icon/` уже собранными; пересобрать из исходников —
`./ui/icon/build-icons.sh` (нужны `rsvg-convert` и ImageMagick).

## Тесты

```bash
go test ./phobos/... ./conf/ ./ui/syntax/          # обычный прогон
go test -tags phoboscref ./phobos/...              # плюс побайтовая сверка с C-обфускатором
```

Сверка требует канонические исходники в `../src/phobos-obfuscator/`.

## Документация

- [`adminregistry.md`](docs/adminregistry.md) — ключи реестра для администратора.
- [`attacksurface.md`](docs/attacksurface.md) — разбор компонентов с точки зрения безопасности.
- [`buildrun.md`](docs/buildrun.md) — сборка, локализация и разработка.
- [`enterprise.md`](docs/enterprise.md) — использование в корпоративной среде.
- [`netquirk.md`](docs/netquirk.md) — особенности маршрутизации и kill-switch.

## Лицензия

Репозиторий распространяется по лицензии MIT. Полный текст — в [`COPYING`](COPYING);
он же устанавливается вместе с программой как `COPYING.txt`.

Код унаследован от WireGuard for Windows, авторские права на него принадлежат WireGuard LLC;
условие MIT о сохранении уведомления об авторстве выполняется файлом `COPYING`.
