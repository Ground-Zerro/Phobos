# PhobosWG

**English** | [Русский](#русский)

[![Build & Publish Image](https://github.com/Ground-Zerro/Phobos/actions/workflows/publish-image.yml/badge.svg?branch=main)](https://github.com/Ground-Zerro/Phobos/actions/workflows/publish-image.yml)
[![GitHub Stars](https://img.shields.io/github/stars/Ground-Zerro/Phobos)](https://github.com/Ground-Zerro/Phobos/stargazers)
[![License](https://img.shields.io/github/license/Ground-Zerro/Phobos)](LICENSE)

PhobosWG is a self-hosted WireGuard server with a web admin panel and a built-in traffic obfuscator. It hides WireGuard from DPI by disguising its packets as a video call, STUN or random noise, and can also serve clients through an obfuscated SOCKS5 proxy. The server is installed with one command; a client is set up with one command, a QR code or a link.

<p align="center">
  <img src="./assets/screenshot.png" width="802" alt="PhobosWG Screenshot" />
</p>

## Features

- **Obfuscated WireGuard.** Traffic is XOR-encoded and masked as an RTP video stream (MEDIA), as STUN, or sent without masking. The WireGuard port itself is never exposed.
- **Obfuscated SOCKS5.** A SOCKS5 proxy with a login and password per client, carried over an obfuscated TCP link that can be masked as TLS.
- **Presets.** Several obfuscator listeners run side by side, each with its own port, key and masking. Any client can be assigned to any of them.
- **WARP egress.** Client traffic can leave through Cloudflare WARP instead of the server's own address.
- **Easy client setup.** A one-line install command for routers and Linux, a QR code, a `phobos://` link or a downloadable package.
- **Admin panel.** Two-factor authentication, client expiry dates, a firewall for each client, IPv6, Prometheus metrics, 22 languages.
- **Single container.** The panel, WireGuard and the obfuscator run in one Docker container on amd64 and arm64.

## Quick start

You need a Linux server with a public IPv4 address and root access. Run:

```shell
curl -fsSL https://raw.githubusercontent.com/Ground-Zerro/Phobos/main/deploy.sh | sudo bash
```

The script installs Docker if it is missing, pulls the ready image and starts PhobosWG. Then open `http://<server-ip>:51831` and follow the setup wizard: create the admin account, confirm the server address and choose a TLS certificate.

If the server has a firewall, open these ports:

| Port            | Purpose                                |
| --------------- | -------------------------------------- |
| TCP 51831       | Admin panel                            |
| UDP 51822–51861 | WireGuard presets, one port per preset |
| TCP 51862–51891 | SOCKS5 presets, one port per preset    |

Docker Compose, install parameters and setup without the wizard are covered in [docs/INSTALL.md](docs/INSTALL.md) (in Russian).

## Clients

| Platform                         | Install                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android 7.0+                     | [PhobosWG-android.apk](https://github.com/Ground-Zerro/Phobos/releases/latest/download/PhobosWG-android.apk), then import the client by QR code or `phobos://` link                                                                                                                                                                                            |
| Windows                          | [x64](https://github.com/Ground-Zerro/Phobos/releases/latest/download/PhobosWG-windows-amd64.msi) · [ARM64](https://github.com/Ground-Zerro/Phobos/releases/latest/download/PhobosWG-windows-arm64.msi) · [x86](https://github.com/Ground-Zerro/Phobos/releases/latest/download/PhobosWG-windows-x86.msi), then import the `phobos://` link or the config file |
| Keenetic / Netcraze with Entware | Install command from the panel                                                                                                                                                                                                                                                                                                                                 |
| OpenWrt / ImmortalWrt            | Install command from the panel                                                                                                                                                                                                                                                                                                                                 |
| Linux (Debian, Ubuntu)           | Install command from the panel, WireGuard presets only                                                                                                                                                                                                                                                                                                         |
| 3x-ui                            | Install command from the panel. It installs the obfuscator; the outbound is added in 3x-ui by hand                                                                                                                                                                                                                                                             |

To get the install command, open the client in the panel and press **Copy install command**. Run the command on the device as root.

Router and Linux packages carry the obfuscator for five CPU architectures: `aarch64`, `armv7`, `mips`, `mipsel` and `x86_64`. OpenWrt alone has more than 60 targets, and a binary for each of them would make the package too large for routers with little flash memory, so other architectures are not built. To check a device, run `uname -m` on it; on OpenWrt, `opkg print-architecture` as well.

## Update and uninstall

Every version installs from scratch: an existing database is not carried over. To move to a new version, remove the current installation and deploy again. Removal deletes all clients and settings, and there is no undo:

```shell
curl -fsSL https://raw.githubusercontent.com/Ground-Zerro/Phobos/main/destroy.sh | sudo bash
```

The script asks you to type `YES` and removes only PhobosWG: its container, volumes, image and `/opt/phoboswg`. Docker and other containers stay in place.

To reinstall, run removal and deployment as one command. Deployment starts only after you confirm the removal:

```shell
curl -fsSL https://raw.githubusercontent.com/Ground-Zerro/Phobos/main/destroy.sh | sudo bash && curl -fsSL https://raw.githubusercontent.com/Ground-Zerro/Phobos/main/deploy.sh | sudo bash
```

## Documentation

Technical documents are in Russian.

- [Installation options](docs/INSTALL.md): Docker Compose, deploy parameters, setup without the wizard
- [Architecture](docs/ARCHITECTURE.md): traffic path, presets, how the obfuscator runs
- [wg-obfuscator parameters](docs/CONFIGURATION.md)
- MEDIA masking: [how it works](docs/MEDIA-guide.md) and [setup](docs/MEDIA-mode.md)
- [`phobos://` link format](docs/phobos-link-format.md)
- [Windows client](windows/README.md)

## Building from source

The Android client takes its third-party libraries from submodules, so clone with them:

```shell
git clone --recurse-submodules https://github.com/Ground-Zerro/Phobos.git
```

- **Server image:** `docker build -t phobos .` in the repository root. `pnpm dev` starts a development container.
- **Android client:** `./gradlew :ui:assembleDebug` in `mobil/wireguard-phobos`. It needs JDK 17 or newer and the Android SDK with NDK 27.2.12479018 and CMake 3.22.1. A release build (`:ui:assembleRelease`) is signed with your own key: put `keystore.properties` with `storeFile`, `storePassword`, `keyAlias` and `keyPassword` next to `gradlew`.
- **Windows client:** see [windows/README.md](windows/README.md).

## License

AGPL-3.0-only, see [LICENSE](LICENSE). PhobosWG is a fork of [wg-easy](https://github.com/wg-easy/wg-easy) © 2021 Emile Nijssen and keeps its license. If you run a modified PhobosWG as a network service, the AGPL requires you to offer its users the source code of the version you run.

[wg-obfuscator](https://github.com/ClusterM/wg-obfuscator) © ClusterM is licensed GPL-3.0. Its sources are in `src/phobos-obfuscator/`; it runs as a separate process and is not linked into the panel. The Windows client is a fork of WireGuard for Windows (MIT, see `windows/COPYING`), and the Android client is a fork of WireGuard for Android (Apache-2.0, see `mobil/wireguard-phobos/COPYING`).

This project is not affiliated, associated, authorized, endorsed by, or in any way officially connected with Jason A. Donenfeld, ZX2C4 or Edge Security. "WireGuard" and the "WireGuard" logo are registered trademarks of Jason A. Donenfeld.

---

# Русский

[English](#phoboswg) | **Русский**

PhobosWG — сервер WireGuard с веб-панелью управления и встроенным обфускатором трафика. Он скрывает WireGuard от DPI, маскируя пакеты под видеозвонок, STUN или случайный шум, а ещё может обслуживать клиентов через обфусцированный SOCKS5-прокси. Сервер ставится одной командой, клиент настраивается одной командой, QR-кодом или ссылкой.

## Возможности

- **Обфусцированный WireGuard.** Трафик кодируется XOR и маскируется под видеопоток RTP (MEDIA), под STUN или идёт без маскировки. Сам порт WireGuard наружу не открывается.
- **Обфусцированный SOCKS5.** SOCKS5-прокси с логином и паролем для каждого клиента поверх обфусцированного TCP-соединения, которое можно замаскировать под TLS.
- **Пресеты.** Несколько обфускаторов работают одновременно, у каждого свой порт, ключ и маскировка. Любого клиента можно назначить на любой из них.
- **Выход через WARP.** Трафик клиентов можно выпускать в интернет через Cloudflare WARP, а не с адреса сервера.
- **Простое подключение клиентов.** Команда установки в одну строку для роутеров и Linux, QR-код, ссылка `phobos://` или архив для скачивания.
- **Панель управления.** Двухфакторная аутентификация, срок действия клиентов, файрвол для каждого клиента, IPv6, метрики Prometheus, 22 языка.
- **Один контейнер.** Панель, WireGuard и обфускатор работают в одном Docker-контейнере на amd64 и arm64.

## Быстрая установка

Нужен Linux-сервер с публичным IPv4-адресом и доступом root. Выполните:

```shell
curl -fsSL https://raw.githubusercontent.com/Ground-Zerro/Phobos/main/deploy.sh | sudo bash
```

Скрипт при необходимости установит Docker, скачает готовый образ и запустит PhobosWG. Затем откройте `http://<IP-сервера>:51831` и пройдите мастер настройки: создайте учётную запись администратора, подтвердите адрес сервера и выберите TLS-сертификат.

Если на сервере включён файрвол, откройте порты:

| Порт            | Назначение                            |
| --------------- | ------------------------------------- |
| TCP 51831       | Панель управления                     |
| UDP 51822–51861 | Пресеты WireGuard, по порту на пресет |
| TCP 51862–51891 | Пресеты SOCKS5, по порту на пресет    |

Docker Compose, параметры установки и установка без мастера описаны в [docs/INSTALL.md](docs/INSTALL.md).

## Клиенты

| Платформа                     | Установка                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android 7.0+                  | [PhobosWG-android.apk](https://github.com/Ground-Zerro/Phobos/releases/latest/download/PhobosWG-android.apk), затем импорт клиента по QR-коду или ссылке `phobos://`                                                                                                                                                                                              |
| Windows                       | [x64](https://github.com/Ground-Zerro/Phobos/releases/latest/download/PhobosWG-windows-amd64.msi) · [ARM64](https://github.com/Ground-Zerro/Phobos/releases/latest/download/PhobosWG-windows-arm64.msi) · [x86](https://github.com/Ground-Zerro/Phobos/releases/latest/download/PhobosWG-windows-x86.msi), затем импорт ссылки `phobos://` или файла конфигурации |
| Keenetic / Netcraze с Entware | Команда установки из панели                                                                                                                                                                                                                                                                                                                                       |
| OpenWrt / ImmortalWrt         | Команда установки из панели                                                                                                                                                                                                                                                                                                                                       |
| Linux (Debian, Ubuntu)        | Команда установки из панели, только пресеты WireGuard                                                                                                                                                                                                                                                                                                             |
| 3x-ui                         | Команда установки из панели. Она ставит обфускатор, outbound в 3x-ui добавляется вручную                                                                                                                                                                                                                                                                          |

Чтобы получить команду установки, откройте клиента в панели и нажмите **Скопировать команду установки**. Выполните команду на устройстве от root.

Пакеты для роутеров и Linux содержат обфускатор для пяти архитектур процессора: `aarch64`, `armv7`, `mips`, `mipsel` и `x86_64`. У одной только OpenWrt больше 60 целевых платформ, и с бинарником под каждую пакет стал бы слишком большим для роутеров с маленькой флеш-памятью, поэтому остальные архитектуры не собираются. Архитектуру устройства покажет команда `uname -m`, на OpenWrt также `opkg print-architecture`.

## Обновление и удаление

Каждая версия устанавливается с нуля: существующая база данных не переносится. Чтобы перейти на новую версию, удалите текущую установку и установите заново. Удаление стирает всех клиентов и настройки без возможности восстановления:

```shell
curl -fsSL https://raw.githubusercontent.com/Ground-Zerro/Phobos/main/destroy.sh | sudo bash
```

Скрипт попросит ввести `YES` и удалит только PhobosWG: контейнер, тома, образ и `/opt/phoboswg`. Docker и другие контейнеры останутся.

Чтобы переустановить, запустите удаление и установку одной командой. Установка начнётся, только если вы подтвердите удаление:

```shell
curl -fsSL https://raw.githubusercontent.com/Ground-Zerro/Phobos/main/destroy.sh | sudo bash && curl -fsSL https://raw.githubusercontent.com/Ground-Zerro/Phobos/main/deploy.sh | sudo bash
```

## Документация

- [Варианты установки](docs/INSTALL.md): Docker Compose, параметры, установка без мастера
- [Архитектура](docs/ARCHITECTURE.md): путь трафика, пресеты, запуск обфускатора
- [Параметры wg-obfuscator](docs/CONFIGURATION.md)
- Маскировка MEDIA: [принцип работы](docs/MEDIA-guide.md) и [настройка](docs/MEDIA-mode.md)
- [Формат ссылки `phobos://`](docs/phobos-link-format.md)
- [Клиент для Windows](windows/README.md)

## Сборка из исходников

Android-клиент берёт сторонние библиотеки из подмодулей, поэтому клонируйте репозиторий вместе с ними:

```shell
git clone --recurse-submodules https://github.com/Ground-Zerro/Phobos.git
```

- **Образ сервера:** `docker build -t phobos .` в корне репозитория. `pnpm dev` запускает контейнер для разработки.
- **Android-клиент:** `./gradlew :ui:assembleDebug` в `mobil/wireguard-phobos`. Нужны JDK 17 или новее и Android SDK с NDK 27.2.12479018 и CMake 3.22.1. Релизная сборка (`:ui:assembleRelease`) подписывается вашим ключом: положите рядом с `gradlew` файл `keystore.properties` с полями `storeFile`, `storePassword`, `keyAlias` и `keyPassword`.
- **Windows-клиент:** см. [windows/README.md](windows/README.md).

## Лицензия

AGPL-3.0-only, см. [LICENSE](LICENSE). PhobosWG — форк [wg-easy](https://github.com/wg-easy/wg-easy) © 2021 Emile Nijssen и сохраняет его лицензию. Если вы запускаете изменённый PhobosWG как сетевой сервис, AGPL обязывает предоставить его пользователям исходный код запущенной версии.

[wg-obfuscator](https://github.com/ClusterM/wg-obfuscator) © ClusterM распространяется по GPL-3.0. Его исходники лежат в `src/phobos-obfuscator/`; он работает отдельным процессом и не линкуется с панелью. Клиент для Windows — форк WireGuard for Windows (MIT, см. `windows/COPYING`), Android-клиент — форк WireGuard for Android (Apache-2.0, см. `mobil/wireguard-phobos/COPYING`).

Проект не связан с Jason A. Donenfeld, ZX2C4 и Edge Security, не одобрен и не поддерживается ими. «WireGuard» и логотип «WireGuard» — зарегистрированные товарные знаки Jason A. Donenfeld.
