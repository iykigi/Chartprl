#include "orgfs.h"
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#define MAXP 2048

/* لە ئەپڵ fsync تەنها دەگاتە کاشی دیسکەکە، F_FULLFSYNC دەگاتە خودی دیسکەکە */
static int sync_fd(int fd) {
#ifdef F_FULLFSYNC
    if (fcntl(fd, F_FULLFSYNC) == 0) return 0;
#endif
    return fsync(fd) == 0 ? 0 : errno;
}

static int parent_of(const char *path, char *out) {
    size_t n = strlen(path);
    if (n == 0 || n >= MAXP) return ENAMETOOLONG;
    memcpy(out, path, n + 1);
    char *s = strrchr(out, '/');
    if (!s) { out[0] = '.'; out[1] = 0; }
    else if (s == out) out[1] = 0;
    else *s = 0;
    return 0;
}

/* گۆڕینی ناوی فایل تەنها کاتێک دەمێنێتەوە کە فۆڵدەرەکەش نووسرا بێت */
static void sync_parent(const char *path) {
    char dir[MAXP];
    if (parent_of(path, dir)) return;
    int fd = open(dir, O_RDONLY | O_CLOEXEC);
    if (fd < 0) return;
    (void)sync_fd(fd);
    close(fd);
}

static int write_all(int fd, const char *p, size_t n) {
    while (n > 0) {
        ssize_t k = write(fd, p, n);
        if (k < 0) {
            if (errno == EINTR) continue;
            return errno;
        }
        if (k == 0) return EIO;
        p += k;
        n -= (size_t)k;
    }
    return 0;
}

int orgfs_mkdirs(const char *path) {
    char b[MAXP];
    size_t n = strlen(path);
    if (n == 0 || n >= MAXP) return ENAMETOOLONG;
    memcpy(b, path, n + 1);
    for (char *p = b + 1;; p++) {
        if (*p != '/' && *p != 0) continue;
        char c = *p;
        *p = 0;
        if (mkdir(b, 0700) != 0 && errno != EEXIST) {
            int e = errno;
            struct stat st;
            if (stat(b, &st) != 0 || !S_ISDIR(st.st_mode)) return e;
        }
        if (c == 0) return 0;
        *p = c;
    }
}

static int with_parent(const char *path) {
    char dir[MAXP];
    int e = parent_of(path, dir);
    return e ? e : orgfs_mkdirs(dir);
}

int orgfs_append(const char *path, const void *data, size_t size) {
    int fd = open(path, O_RDWR | O_APPEND | O_CLOEXEC), fresh = 0;
    if (fd < 0 && errno == ENOENT) {
        int e = with_parent(path);
        if (e) return e;
        fd = open(path, O_RDWR | O_APPEND | O_CREAT | O_CLOEXEC, 0600);
        fresh = 1;
    }
    if (fd < 0) return errno;
    struct stat st;
    if (fstat(fd, &st) != 0) { int e = errno; close(fd); return e; }
    int e = 0;
    /* ئەگەر دوا دێڕ ناتەواو بوو، دێڕی نوێ پێوەی نالکێت */
    if (st.st_size > 0) {
        char last = '\n';
        if (pread(fd, &last, 1, st.st_size - 1) == 1 && last != '\n') e = write_all(fd, "\n", 1);
    }
    if (!e) e = write_all(fd, data, size);
    if (!e) e = sync_fd(fd);
    /* نووسینی نیوەچڵ دەگەڕێنرێتەوە */
    if (e && ftruncate(fd, st.st_size) == 0) (void)sync_fd(fd);
    if (close(fd) != 0 && !e) e = errno;
    if (!e && fresh) sync_parent(path);
    return e;
}

int orgfs_write(const char *path, const void *data, size_t size) {
    char tmp[MAXP];
    if (snprintf(tmp, sizeof tmp, "%s.new", path) >= (int)sizeof tmp) return ENAMETOOLONG;
    int fd = open(tmp, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0600);
    if (fd < 0 && errno == ENOENT) {
        int e = with_parent(path);
        if (e) return e;
        fd = open(tmp, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0600);
    }
    if (fd < 0) return errno;
    int e = write_all(fd, data, size);
    if (!e) e = sync_fd(fd);
    if (close(fd) != 0 && !e) e = errno;
    if (!e && rename(tmp, path) != 0) e = errno;
    if (e) { unlink(tmp); return e; }
    sync_parent(path);
    return 0;
}

int orgfs_remove(const char *path) {
    if (unlink(path) != 0 && errno != ENOENT) return errno;
    return 0;
}

int orgfs_move(const char *from, const char *to) {
    if (rename(from, to) != 0) return errno;
    sync_parent(to);
    return 0;
}

int orgfs_safe(const char *r) {
    if (!r || !*r || *r == '/' || strlen(r) > 512) return 0;
    for (const char *p = r; *p; p++) {
        if (*p == '\\' || (unsigned char)*p < 32) return 0;
        if (*p == '.' && (p == r || p[-1] == '/') && (p[1] == 0 || p[1] == '/' || (p[1] == '.' && (p[2] == 0 || p[2] == '/')))) return 0;
        if (*p == '/' && (p[1] == '/' || p[1] == 0)) return 0;
    }
    return 1;
}
