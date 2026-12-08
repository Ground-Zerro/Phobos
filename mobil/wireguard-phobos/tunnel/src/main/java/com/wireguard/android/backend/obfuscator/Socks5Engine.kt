/*
 * Copyright © 2025 Phobos. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
package com.wireguard.android.backend.obfuscator

import android.util.Log

/**
 * In-process SOCKS5 obfuscator running the canonical C engine in role=client. It
 * listens on 127.0.0.1:[listenPort] as a real SOCKS5 server and tunnels every
 * connection over an obfuscated TCP link to the role=server endpoint. tun2socks
 * feeds device traffic into this listener; the engine's upstream sockets are
 * protected from the VPN tun via [NativeSocks5.setProtector].
 *
 * [serverIps] carries the endpoint's resolved literals in system preference
 * order (IPv6 and IPv4); the engine dials the first and falls back to the other
 * family if that address is unreachable.
 */
class Socks5Engine(
    private val serverIps: Array<String>,
    private val serverPort: Int,
    private val key: ByteArray,
    private val maskingId: Int,
    private val mediaSsrc: Long,
    val listenPort: Int
) {
    @Volatile
    private var handle: Long = 0

    fun start() {
        check(handle == 0L) { "SOCKS5 engine already started" }
        check(key.isNotEmpty()) { "Obfuscation key is empty" }
        check(serverIps.isNotEmpty()) { "No server address resolved" }
        val h = NativeSocks5.start(serverIps, serverPort, key, maskingId, mediaSsrc, listenPort)
        check(h != 0L) { "Failed to start SOCKS5 obfuscator engine" }
        handle = h
        Log.i(TAG, "SOCKS5 obfuscator started: 127.0.0.1:$listenPort -> ${serverIps.joinToString()}:$serverPort")
    }

    fun stop() {
        val h = handle
        handle = 0
        if (h != 0L) {
            NativeSocks5.stop(h)
            Log.i(TAG, "SOCKS5 obfuscator stopped")
        }
    }

    companion object {
        private const val TAG = "WireGuard/Socks5"
    }
}
