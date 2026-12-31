/* نووسین لەسەر فایل بە شێوەیەک کە بە کوژانەوەی لەناکاو تێکنەچێت */
#ifndef ORGFS_H
#define ORGFS_H
#include <stddef.h>

/* هەموویان 0 دەگەڕێننەوە، یان ژمارەی هەڵەی errno. کاتێک 0 دەگەڕێتەوە، داتاکە لەسەر دیسکە */
int orgfs_append(const char *path, const void *data, size_t size);
int orgfs_write(const char *path, const void *data, size_t size);
int orgfs_remove(const char *path);
int orgfs_move(const char *from, const char *to);
int orgfs_mkdirs(const char *path);

/* ڕێچکەی ناو فۆڵدەری داتا: نە بەتاڵ، نە «..»، نە سەرەتای «/» */
int orgfs_safe(const char *relative);

#endif
