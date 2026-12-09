/*
 * Copyright © 2025 Phobos. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
package com.wireguard.android.backend.tun2socks

/**
 * JNI surface of the vendored hev-socks5-tunnel engine (`libhev-socks5-tunnel.so`).
 * The native methods are bound by that library's own `JNI_OnLoad` via
 * `RegisterNatives` against this exact class name; it is compiled with
 * `-DPKGNAME=com/wireguard/android/backend/tun2socks`, so the package and class
 * name must not change without updating the native build flag.
 */
object TProxyService {
    external fun TProxyStartService(configPath: String, fd: Int)

    external fun TProxyStopService()

    external fun TProxyGetStats(): LongArray
}
