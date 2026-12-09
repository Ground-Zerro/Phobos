/*
 * Copyright © 2025 Phobos. All Rights Reserved.
 * SPDX-License-Identifier: Apache-2.0
 */
package com.wireguard.android.backend.obfuscator

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class Socks5ParserTest {
    private val socks5Config = """
        [instance]
        mode = socks5
        role = client
        source-if = 127.0.0.1
        source-lport = 1080
        target = vpn.example.com:51824
        key = XR0NEf8MhGAGcCpc
        masking = MEDIA
        verbose = error
        media-ssrc = 305419896

        [socks5]
        login = Ab3Kq
        password = Zx9Lm
    """.trimIndent()

    private val wireguardConfig = """
        [Interface]
        PrivateKey = MBrnZoTdyT/LR4XpB7tElSxyVTQdXFw0tvVJOMSL/GI=
        Address = 10.8.0.4/32

        [Peer]
        PublicKey = g/G4y2XkTY5mPLMYYXXCarvyxUSHUzM1vpIYRHwwFT4=
        AllowedIPs = 0.0.0.0/0
        Endpoint = 127.0.0.1:13255

        [instance]
        source-lport = 13255
        target = 130.49.185.136:51824
        key = abc
        masking = STUN
    """.trimIndent()

    @Test
    fun detects_socks5_mode() {
        assertTrue(ObfuscatorConfigParser.hasSocks5Mode(socks5Config))
        assertFalse(ObfuscatorConfigParser.hasSocks5Mode(wireguardConfig))
    }

    @Test
    fun parses_socks5_settings() {
        val s = ObfuscatorConfigParser.parseSocks5(socks5Config)!!
        assertEquals("vpn.example.com:51824", s.target)
        assertEquals("vpn.example.com", s.targetHost)
        assertEquals(51824, s.targetPort)
        assertEquals("XR0NEf8MhGAGcCpc", s.key)
        assertEquals(Masking.MEDIA, s.maskingType)
        assertEquals(2, s.maskingId)
        assertEquals(305419896L, s.mediaSsrc)
        assertEquals("Ab3Kq", s.login)
        assertEquals("Zx9Lm", s.password)
        assertEquals(1080, s.listenPort)
        assertTrue(s.isValid)
    }

    @Test
    fun wireguard_config_is_not_socks5() {
        assertNull(ObfuscatorConfigParser.parseSocks5(wireguardConfig))
    }

    @Test
    fun parses_ipv6_target() {
        val ipv6Config = socks5Config.replace(
            "target = vpn.example.com:51824",
            "target = [2001:db8::1]:51824"
        )
        val s = ObfuscatorConfigParser.parseSocks5(ipv6Config)!!
        assertEquals("2001:db8::1", s.targetHost)
        assertEquals(51824, s.targetPort)
        assertTrue(s.isValid)
    }

    @Test
    fun parses_ipv4_target() {
        val ipv4Config = socks5Config.replace(
            "target = vpn.example.com:51824",
            "target = 203.0.113.7:51824"
        )
        val s = ObfuscatorConfigParser.parseSocks5(ipv4Config)!!
        assertEquals("203.0.113.7", s.targetHost)
        assertEquals(51824, s.targetPort)
        assertTrue(s.isValid)
    }

    @Test
    fun invalid_socks5_missing_target_is_null() {
        val noTarget = """
            [instance]
            mode = socks5
            key = abc
        """.trimIndent()
        assertNull(ObfuscatorConfigParser.parseSocks5(noTarget))
    }
}
