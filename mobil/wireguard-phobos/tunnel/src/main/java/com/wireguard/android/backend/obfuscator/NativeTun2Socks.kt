/*
 * Copyright © 2025 Phobos. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
package com.wireguard.android.backend.obfuscator

import android.content.Context
import android.util.Log
import com.wireguard.android.backend.tun2socks.TProxyService
import com.wireguard.android.util.SharedLibraryLoader
import java.io.File

/**
 * Drives the vendored hev-socks5-tunnel engine: reads the VpnService tun fd and
 * forwards every flow (TCP + UDP via SOCKS5 UDP ASSOCIATE) to the local SOCKS5
 * listener exposed by [Socks5Engine]. Only one instance may run at a time
 * (the native engine is a singleton).
 */
object NativeTun2Socks {
    private const val TAG = "WireGuard/Tun2Socks"
    private const val CONFIG_FILE = "tun2socks.yml"

    @Volatile
    private var loaded = false

    @Synchronized
    fun ensureLoaded(context: Context) {
        if (loaded) return
        SharedLibraryLoader.loadSharedLibrary(context, "hev-socks5-tunnel")
        loaded = true
    }

    fun start(
        context: Context,
        tunFd: Int,
        socks5Port: Int,
        login: String,
        password: String,
        mtu: Int
    ) {
        ensureLoaded(context)
        val config = buildConfig(socks5Port, login, password, mtu)
        val file = File(context.cacheDir, CONFIG_FILE)
        file.writeText(config)
        TProxyService.TProxyStartService(file.absolutePath, tunFd)
        Log.i(TAG, "tun2socks started -> 127.0.0.1:$socks5Port")
    }

    fun stop() {
        TProxyService.TProxyStopService()
        Log.i(TAG, "tun2socks stopped")
    }

    private fun buildConfig(socks5Port: Int, login: String, password: String, mtu: Int): String {
        val sb = StringBuilder()
        sb.append("tunnel:\n")
        sb.append("  mtu: ").append(mtu).append('\n')
        sb.append("  ipv4: 198.18.0.1\n")
        sb.append("  ipv6: 'fc00::1'\n")
        sb.append("socks5:\n")
        sb.append("  port: ").append(socks5Port).append('\n')
        sb.append("  address: 127.0.0.1\n")
        sb.append("  udp: 'udp'\n")
        if (login.isNotEmpty() && password.isNotEmpty()) {
            sb.append("  username: '").append(yamlEscape(login)).append("'\n")
            sb.append("  password: '").append(yamlEscape(password)).append("'\n")
        }
        sb.append("misc:\n")
        sb.append("  log-level: error\n")
        return sb.toString()
    }

    private fun yamlEscape(value: String): String = value.replace("'", "''")
}
