/*
 * Copyright © 2025 Phobos. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
package com.wireguard.android.backend.obfuscator

import android.content.Context
import com.wireguard.android.util.SharedLibraryLoader

object NativeSocks5 {
    fun interface SocketProtector {
        fun protect(fd: Int): Boolean
    }

    @Volatile
    private var loaded = false

    @Volatile
    private var protector: SocketProtector? = null

    @Synchronized
    fun ensureLoaded(context: Context) {
        if (loaded) return
        SharedLibraryLoader.loadSharedLibrary(context, "wg-obfuscator")
        loaded = true
    }

    fun setProtector(p: SocketProtector?) {
        protector = p
    }

    @JvmStatic
    fun protectSocket(fd: Int): Boolean = protector?.protect(fd) ?: false

    fun start(
        serverIps: Array<String>,
        serverPort: Int,
        key: ByteArray,
        maskingId: Int,
        mediaSsrc: Long,
        listenPort: Int
    ): Long = nativeStart(serverIps, serverPort, key, maskingId, mediaSsrc, listenPort)

    fun stop(handle: Long) = nativeStop(handle)

    private external fun nativeStart(
        serverIps: Array<String>,
        serverPort: Int,
        key: ByteArray,
        maskingId: Int,
        mediaSsrc: Long,
        listenPort: Int
    ): Long

    private external fun nativeStop(handle: Long)
}
