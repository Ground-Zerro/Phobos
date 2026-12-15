#define _GNU_SOURCE
#include <fcntl.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <unistd.h>
#include "wg-obfuscator.h"

#define LOG_LINE_MAX 1024

static int log_fd = STDERR_FILENO;
static int log_to_socket = 0;
static unsigned int log_dropped = 0;

void log_init(void) {
    struct stat st;
    if (fstat(STDERR_FILENO, &st) != 0) return;
    if (S_ISSOCK(st.st_mode)) {
        log_to_socket = 1;
    } else if (S_ISFIFO(st.st_mode)) {
        int fd = open("/proc/self/fd/2", O_WRONLY | O_NONBLOCK | O_APPEND | O_CLOEXEC);
        if (fd >= 0) log_fd = fd;
    }
}

static int emit(const char *buf, size_t len) {
    ssize_t written = log_to_socket
        ? send(log_fd, buf, len, MSG_DONTWAIT | MSG_NOSIGNAL)
        : write(log_fd, buf, len);
    return written == (ssize_t)len;
}

static int emit_drop_report(void) {
    unsigned int dropped = __atomic_exchange_n(&log_dropped, 0, __ATOMIC_RELAXED);
    if (!dropped) return 1;
    char note[320];
    int n = snprintf(note, sizeof(note), "[%s][W] %u log line(s) dropped: log reader was not keeping up\n",
                     section_name, dropped);
    if (n > 0 && (size_t)n < sizeof(note) && emit(note, (size_t)n)) return 1;
    __atomic_fetch_add(&log_dropped, dropped, __ATOMIC_RELAXED);
    return 0;
}

void log_write(int level, const char *fmt, ...) {
    static const char level_chars[] = { 'E', 'W', 'I', 'D', 'T' };
    char buf[LOG_LINE_MAX];
    size_t cap = sizeof(buf) - 1;
    char level_char = level >= LL_ERROR && level <= LL_TRACE ? level_chars[level] : '?';
    int prefix = snprintf(buf, cap, "[%s][%c] ", section_name, level_char);
    if (prefix < 0) return;
    size_t len = (size_t)prefix < cap ? (size_t)prefix : cap - 1;

    va_list ap;
    va_start(ap, fmt);
    int body = vsnprintf(buf + len, cap - len, fmt, ap);
    va_end(ap);
    if (body < 0) return;
    len += (size_t)body < cap - len ? (size_t)body : cap - len - 1;
    buf[len++] = '\n';

    if (!emit_drop_report() || !emit(buf, len)) {
        __atomic_fetch_add(&log_dropped, 1, __ATOMIC_RELAXED);
    }
}
