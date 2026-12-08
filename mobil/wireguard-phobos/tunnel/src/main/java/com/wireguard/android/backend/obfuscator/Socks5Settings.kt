/*
 * Copyright © 2025 Phobos. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
package com.wireguard.android.backend.obfuscator

/**
 * Parameters of a SOCKS5-mode Phobos tunnel. Unlike the WireGuard path these do
 * not belong to any peer: the config carries no `[Interface]`/`[Peer]`, only the
 * obfuscator `[instance]` (mode=socks5) and a `[socks5]` credentials section.
 */
data class Socks5Settings(
    val target: String,
    val key: String,
    val maskingType: String = Masking.NONE,
    val mediaSsrc: Long = 0,
    val login: String = "",
    val password: String = "",
    val listenPort: Int = DEFAULT_LISTEN_PORT
) {
    val maskingId: Int
        get() = Masking.socks5MaskId(maskingType)

    val targetHost: String
        get() {
            val spec = target.trim()
            val close = spec.indexOf(']')
            if (spec.startsWith("[") && close > 0) return spec.substring(1, close)
            return spec.substringBeforeLast(':', spec)
        }

    val targetPort: Int
        get() {
            val spec = target.trim()
            val close = spec.indexOf(']')
            val tail = if (spec.startsWith("[") && close > 0) spec.substring(close + 1) else spec
            return tail.substringAfterLast(':', "").toIntOrNull() ?: 0
        }

    val isValid: Boolean
        get() = targetHost.isNotEmpty() && targetPort in 1..65535 && key.isNotEmpty()

    companion object {
        const val DEFAULT_LISTEN_PORT = 1080
    }
}
