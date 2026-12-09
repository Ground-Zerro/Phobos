#define _GNU_SOURCE
#include <jni.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <arpa/inet.h>

#include "wg-obfuscator.h"
#include "socks5.h"
#include "socks5_mask.h"
#include "resolve.h"

int verbose = LL_ERROR;
char section_name[256] = "socks5";

char *trim(char *s) {
    if (!s) return s;
    while (*s == ' ' || *s == '\t') s++;
    size_t n = strlen(s);
    while (n > 0 && (s[n - 1] == ' ' || s[n - 1] == '\t' || s[n - 1] == '\r' || s[n - 1] == '\n'))
        s[--n] = 0;
    return s;
}

typedef struct {
    socks5_context_t ctx;
    obfuscator_config_t config;
    char xor_key[256];
} s5_client_t;

static JavaVM *g_vm = NULL;
static jclass g_cls = NULL;
static jmethodID g_protect_mid = NULL;

static void protect_cb(int fd) {
    if (g_vm == NULL || g_cls == NULL || g_protect_mid == NULL) return;
    JNIEnv *env = NULL;
    int attached = 0;
    if ((*g_vm)->GetEnv(g_vm, (void **) &env, JNI_VERSION_1_6) != JNI_OK) {
        if ((*g_vm)->AttachCurrentThread(g_vm, &env, NULL) != 0) return;
        attached = 1;
    }
    (*env)->CallStaticBooleanMethod(env, g_cls, g_protect_mid, (jint) fd);
    if ((*env)->ExceptionCheck(env)) (*env)->ExceptionClear(env);
    if (attached) (*g_vm)->DetachCurrentThread(g_vm);
}

static int collect_server_addresses(JNIEnv *env, jobjectArray serverIps, resolved_host_t *out) {
    out->count = 0;
    const jsize n = (*env)->GetArrayLength(env, serverIps);
    for (jsize i = 0; i < n && out->count < RESOLVED_MAX; i++) {
        jstring item = (jstring) (*env)->GetObjectArrayElement(env, serverIps, i);
        if (item == NULL) continue;
        const char *text = (*env)->GetStringUTFChars(env, item, NULL);
        if (text != NULL) {
            resolved_host_t one;
            if (resolve_host(text, AF_UNSPEC, &one) == 0) {
                int duplicate = 0;
                for (int j = 0; j < out->count; j++) {
                    if (out->addr[j].ss_family == one.addr[0].ss_family) duplicate = 1;
                }
                if (!duplicate) out->addr[out->count++] = one.addr[0];
            }
            (*env)->ReleaseStringUTFChars(env, item, text);
        }
        (*env)->DeleteLocalRef(env, item);
    }
    return out->count > 0 ? 0 : -1;
}

JNIEXPORT jlong JNICALL
Java_com_wireguard_android_backend_obfuscator_NativeSocks5_nativeStart(
        JNIEnv *env, jobject thiz, jobjectArray serverIps, jint serverPort, jbyteArray key,
        jint maskingId, jlong mediaSsrc, jint listenPort) {
    if (serverIps == NULL || key == NULL || listenPort <= 0 || listenPort > 65535)
        return 0;

    if (g_vm == NULL) (*env)->GetJavaVM(env, &g_vm);
    if (g_cls == NULL) {
        jclass cls = (*env)->GetObjectClass(env, thiz);
        g_cls = (jclass) (*env)->NewGlobalRef(env, cls);
        (*env)->DeleteLocalRef(env, cls);
        g_protect_mid = (*env)->GetStaticMethodID(env, g_cls, "protectSocket", "(I)Z");
        if ((*env)->ExceptionCheck(env)) (*env)->ExceptionClear(env);
    }

    const jsize key_length = (*env)->GetArrayLength(env, key);
    if (key_length <= 0 || key_length > 255) return 0;

    s5_client_t *cl = calloc(1, sizeof(s5_client_t));
    if (cl == NULL) return 0;

    jbyte *k = (*env)->GetByteArrayElements(env, key, NULL);
    if (k == NULL) {
        free(cl);
        return 0;
    }
    memcpy(cl->xor_key, k, (size_t) key_length);
    cl->xor_key[key_length] = 0;
    (*env)->ReleaseByteArrayElements(env, key, k, JNI_ABORT);

    obfuscator_config_t *cfg = &cl->config;
    cfg->mode = MODE_SOCKS5;
    cfg->socks5_role = S5_ROLE_CLIENT;
    cfg->socks5_mask = (uint8_t) maskingId;
    cfg->media_ssrc = (uint32_t) (mediaSsrc & 0xFFFFFFFFL);
    cfg->max_clients = MAX_CLIENTS_DEFAULT;
    cfg->idle_timeout = IDLE_TIMEOUT_DEFAULT;
    cfg->max_dummy_length_data = MAX_DUMMY_LENGTH_DATA_DEFAULT;
    cfg->threads = 2;
    cfg->listen_port = listenPort;
    cfg->listen_port_set = 1;
    cfg->forward_host_port_set = 1;

    if (collect_server_addresses(env, serverIps, &cfg->resolved_forward) != 0) {
        free(cl);
        return 0;
    }
    cfg->resolved_forward_set = 1;

    struct sockaddr_in fwd;
    memset(&fwd, 0, sizeof(fwd));
    fwd.sin_family = AF_INET;
    fwd.sin_port = htons((uint16_t) serverPort);

    socks5_set_socket_protect(protect_cb);

    if (socks5_init(&cl->ctx, cfg) != 0) {
        free(cl);
        return 0;
    }
    in_addr_t loopback = htonl(INADDR_LOOPBACK);
    if (socks5_start(&cl->ctx, cfg, cl->xor_key, (int) key_length, &fwd, loopback,
                     (uint16_t) listenPort) != 0) {
        socks5_shutdown(&cl->ctx);
        socks5_join(&cl->ctx);
        free(cl);
        return 0;
    }
    return (jlong) (intptr_t) cl;
}

JNIEXPORT void JNICALL
Java_com_wireguard_android_backend_obfuscator_NativeSocks5_nativeStop(
        JNIEnv *env, jobject thiz, jlong handle) {
    (void) env;
    (void) thiz;
    if (handle == 0) return;
    s5_client_t *cl = (s5_client_t *) (intptr_t) handle;
    socks5_shutdown(&cl->ctx);
    socks5_join(&cl->ctx);
    free(cl);
}
