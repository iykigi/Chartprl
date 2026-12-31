#import "OrgFiles.h"
#include <errno.h>
#include "orgfs.h"

@implementation OrgFiles {
    NSString *_first, *_second, *_bookmark;
    NSURL *_extra; /* ئەو فۆڵدەرەی بەکارهێنەر خۆی هەڵیبژاردووە */
}

- (instancetype)init {
    self = [super init];
    if (self) {
        NSString *docs = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject;
        NSString *support = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject;
        _first = [docs stringByAppendingPathComponent:@"OrgChart-Data"];
        _second = [support stringByAppendingPathComponent:@"OrgChart-Data-2"];
        _bookmark = [support stringByAppendingPathComponent:@"folder.bookmark"];
        orgfs_mkdirs(_first.fileSystemRepresentation);
        orgfs_mkdirs(_second.fileSystemRepresentation);
        NSData *data = [NSData dataWithContentsOfFile:_bookmark];
        if (data) {
            BOOL stale = NO;
            NSURL *url = [NSURL URLByResolvingBookmarkData:data options:0 relativeToURL:nil bookmarkDataIsStale:&stale error:nil];
            if (url && [url startAccessingSecurityScopedResource]) {
                _extra = url;
                if (stale) [self saveBookmark:url];
            }
        }
    }
    return self;
}

- (BOOL)saveBookmark:(NSURL *)url {
    NSData *data = [url bookmarkDataWithOptions:0 includingResourceValuesForKeys:nil relativeToURL:nil error:nil];
    return data && orgfs_write(_bookmark.fileSystemRepresentation, data.bytes, data.length) == 0;
}

- (BOOL)useFolder:(NSURL *)url {
    if (![url startAccessingSecurityScopedResource]) return NO;
    if (![self saveBookmark:url]) {
        [url stopAccessingSecurityScopedResource];
        return NO;
    }
    @synchronized (self) {
        [_extra stopAccessingSecurityScopedResource];
        _extra = url;
    }
    return YES;
}

- (void)dropFolder {
    @synchronized (self) {
        [_extra stopAccessingSecurityScopedResource];
        _extra = nil;
    }
    orgfs_remove(_bookmark.fileSystemRepresentation);
}

- (NSString *)extraName {
    NSURL *url;
    @synchronized (self) { url = _extra; }
    if (!url) return [NSFileManager.defaultManager fileExistsAtPath:_bookmark] ? @"فۆڵدەرەکەت" : @"";
    NSString *name = nil;
    [url getResourceValue:&name forKey:NSURLLocalizedNameKey error:nil];
    return name.length ? name : url.lastPathComponent;
}

/* ---- فایلەکانی داتا ---- */

/* دێڕێکی تێکچوو نابێت ببێتە هۆی ونبوونی دێڕەکانی تر، بۆیە هەر دێڕێک بە جیا دەخوێنرێتەوە */
static NSString *textOf(NSData *data) {
    NSString *all = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (all) return all;
    NSMutableString *out = [NSMutableString string];
    const char *p = data.bytes, *end = p + data.length;
    while (p < end) {
        const char *q = memchr(p, '\n', (size_t)(end - p));
        size_t n = (size_t)((q ? q : end) - p);
        NSString *line = [[NSString alloc] initWithBytes:p length:n encoding:NSUTF8StringEncoding];
        if (line) [out appendString:line];
        [out appendString:@"\n"];
        p += n + 1;
    }
    return out;
}

static NSDictionary *code(int e) { return @{@"e": @(e)}; }

- (NSDictionary *)one:(NSDictionary *)o {
    NSString *kind = o[@"k"], *rel = o[@"p"];
    NSInteger folder = [o[@"f"] integerValue];
    NSURL *extra = nil;
    if (folder == 2) @synchronized (self) { extra = _extra; }
    NSString *base = folder == 0 ? _first : folder == 1 ? _second : extra.path;
    if (!base) return code(ENOENT);
    BOOL list = [kind isEqualToString:@"list"];
    if (![rel isKindOfClass:NSString.class] || (!(list && rel.length == 0) && !orgfs_safe(rel.UTF8String))) return code(EINVAL);
    NSString *path = rel.length ? [base stringByAppendingPathComponent:rel] : base;

    if (list) {
        NSError *error = nil;
        NSArray<NSString *> *names = [NSFileManager.defaultManager contentsOfDirectoryAtPath:path error:&error];
        if (!names) return code(ENOENT);
        NSMutableArray *found = [NSMutableArray arrayWithCapacity:names.count];
        for (NSString *n in names) {
            NSDictionary *a = [NSFileManager.defaultManager attributesOfItemAtPath:[path stringByAppendingPathComponent:n] error:nil];
            [found addObject:@{@"n": n.precomposedStringWithCanonicalMapping, @"s": @(a.fileSize)}];
        }
        return @{@"e": @0, @"d": found};
    }

    __block NSDictionary *result = code(EIO);
    void (^work)(NSString *) = ^(NSString *p) {
        const char *fs = p.fileSystemRepresentation;
        if ([kind isEqualToString:@"read"]) {
            NSData *d = [NSData dataWithContentsOfFile:p];
            if (!d) result = code(ENOENT);
            else result = @{@"e": @0, @"d": [o[@"b"] boolValue] ? [d base64EncodedStringWithOptions:0] : textOf(d)};
        } else if ([kind isEqualToString:@"append"] || [kind isEqualToString:@"write"]) {
            NSString *s = o[@"d"];
            if (![s isKindOfClass:NSString.class]) { result = code(EINVAL); return; }
            NSData *d = [o[@"b"] boolValue] ? [[NSData alloc] initWithBase64EncodedString:s options:0] : [s dataUsingEncoding:NSUTF8StringEncoding];
            if (!d) { result = code(EINVAL); return; }
            result = code([kind isEqualToString:@"append"] ? orgfs_append(fs, d.bytes, d.length) : orgfs_write(fs, d.bytes, d.length));
        } else if ([kind isEqualToString:@"del"]) {
            result = code(orgfs_remove(fs));
        } else if ([kind isEqualToString:@"move"]) {
            NSString *to = o[@"to"];
            if (![to isKindOfClass:NSString.class] || !orgfs_safe(to.UTF8String)) { result = code(EINVAL); return; }
            result = code(orgfs_move(fs, [base stringByAppendingPathComponent:to].fileSystemRepresentation));
        } else {
            result = code(EINVAL);
        }
    };
    if (folder != 2) {
        work(path);
        return result;
    }
    /* iCloud: بە هەماهەنگی لەگەڵ سیستەمەکە، تا فایلێکی دانەبەزیو سەرەتا دابەزێنرێت */
    NSFileCoordinator *c = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
    NSURL *url = [NSURL fileURLWithPath:path];
    NSError *error = nil;
    if ([kind isEqualToString:@"read"]) [c coordinateReadingItemAtURL:url options:0 error:&error byAccessor:^(NSURL *u) { work(u.path); }];
    else [c coordinateWritingItemAtURL:url options:0 error:&error byAccessor:^(NSURL *u) { work(u.path); }];
    return result;
}

- (NSArray<NSDictionary *> *)run:(NSArray<NSDictionary *> *)ops {
    NSMutableArray *out = [NSMutableArray arrayWithCapacity:ops.count];
    BOOL skip = NO;
    for (NSDictionary *o in ops) {
        if (skip) {
            [out addObject:code(-1)];
            continue;
        }
        @autoreleasepool {
            NSDictionary *r = [self one:o];
            [out addObject:r];
            if ([r[@"e"] intValue] != 0 && [o[@"must"] boolValue]) skip = YES;
        }
    }
    return out;
}

/* ---- orgapp:// ---- */

- (NSData *)photo:(NSString *)ident type:(NSString **)type {
    NSDictionary<NSString *, NSString *> *types = @{@"jpg": @"image/jpeg", @"png": @"image/png", @"webp": @"image/webp"};
    NSCharacterSet *bad = [NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"].invertedSet;
    if (ident.length == 0 || ident.length > 80 || [ident rangeOfCharacterFromSet:bad].location != NSNotFound) return nil;
    for (NSString *base in @[_first, _second]) {
        for (NSString *ext in types) {
            NSData *d = [NSData dataWithContentsOfFile:[NSString stringWithFormat:@"%@/photos/%@.%@", base, ident, ext]];
            if (d.length) {
                *type = types[ext];
                return d;
            }
        }
    }
    return nil;
}

- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)task {
    NSURL *url = task.request.URL;
    NSString *path = url.path.length > 1 ? url.path : @"/index.html", *type = nil;
    NSData *data = nil;
    NSDictionary<NSString *, NSString *> *files = @{
        @"/index.html": @"text/html; charset=utf-8",
        @"/store.js": @"text/javascript; charset=utf-8",
        @"/shim.js": @"text/javascript; charset=utf-8",
        @"/xlsx.js": @"text/javascript; charset=utf-8",
    };
    if ([path hasPrefix:@"/_blob/"]) {
        data = [self photo:[path substringFromIndex:7] type:&type];
    } else if (files[path]) {
        type = files[path];
        NSURL *file = [NSBundle.mainBundle URLForResource:[path substringFromIndex:1] withExtension:nil subdirectory:@"Web"];
        if (file) data = [NSData dataWithContentsOfURL:file];
    }
    if (!data) {
        [task didFailWithError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorFileDoesNotExist userInfo:nil]];
        return;
    }
    /* پەڕەکە هیچ پەیوەندییەکی ئینتەرنێتی بۆ ناکرێت: داتا لە ئایفۆنەکە دەرناچێت مەگەر خۆت بینێریت */
    NSString *policy = @"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; connect-src 'self' data: blob:; base-uri 'none'; form-action 'none'";
    NSDictionary *headers = @{
        @"Content-Type": type,
        @"Content-Length": [NSString stringWithFormat:@"%lu", (unsigned long)data.length],
        @"Content-Security-Policy": policy,
        @"Cache-Control": @"no-store",
    };
    [task didReceiveResponse:[[NSHTTPURLResponse alloc] initWithURL:url statusCode:200 HTTPVersion:@"HTTP/1.1" headerFields:headers]];
    [task didReceiveData:data];
    [task didFinish];
}

- (void)webView:(WKWebView *)webView stopURLSchemeTask:(id<WKURLSchemeTask>)task {
}

@end
