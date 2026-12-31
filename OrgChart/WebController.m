#import "WebController.h"
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <WebKit/WebKit.h>
#import "OrgFiles.h"

typedef void (^OrgReply)(NSDictionary *answer);

@interface WebController () <WKNavigationDelegate, WKScriptMessageHandlerWithReply, UIDocumentPickerDelegate>
@end

@implementation WebController {
    WKWebView *_web;
    OrgFiles *_files;
    dispatch_queue_t _queue;
    OrgReply _picked;
    BOOL _full;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    UIColor *ground = [UIColor colorNamed:@"Launch"];
    self.view.backgroundColor = ground;
    _files = [[OrgFiles alloc] init];
    /* هەموو کارێکی فایل بە ڕیز، یەک لە دوای یەک */
    _queue = dispatch_queue_create("orgchart.files", dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0));

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    [config setURLSchemeHandler:_files forURLScheme:@"orgapp"];
    [config.userContentController addScriptMessageHandlerWithReply:self contentWorld:WKContentWorld.pageWorld name:@"org"];

    _web = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    _web.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    _web.navigationDelegate = self;
    _web.allowsLinkPreview = NO;
    _web.opaque = NO;
    _web.backgroundColor = ground;
    _web.underPageBackgroundColor = ground;
    /* پەڕەکە خۆی بۆشایی Dynamic Island و هێڵی خوارەوە ڕێک دەخات */
    _web.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
#if DEBUG
    _web.inspectable = YES;
#endif
    [self.view addSubview:_web];
    [self open];
}

- (BOOL)prefersStatusBarHidden { return _full; }
- (UIStatusBarAnimation)preferredStatusBarUpdateAnimation { return UIStatusBarAnimationFade; }
- (BOOL)prefersHomeIndicatorAutoHidden { return _full; }

- (void)open {
    [_web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:@"orgapp://local/index.html"]]];
}

/* ---- پەیام لە پەڕەکەوە ---- */

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message replyHandler:(void (^)(id _Nullable reply, NSString *_Nullable errorMessage))replyHandler {
    OrgReply reply = ^(NSDictionary *answer) {
        NSData *data = [NSJSONSerialization dataWithJSONObject:answer options:0 error:nil];
        NSString *text = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            if (text) replyHandler(text, nil);
            else replyHandler(nil, @"json");
        });
    };
    NSDictionary *m = nil;
    if ([message.body isKindOfClass:NSString.class]) m = [NSJSONSerialization JSONObjectWithData:[(NSString *)message.body dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
    if (![m isKindOfClass:NSDictionary.class] || ![m[@"op"] isKindOfClass:NSString.class]) {
        replyHandler(nil, @"invalid");
        return;
    }
    NSString *op = m[@"op"];
    if ([op isEqualToString:@"fs"]) {
        NSArray *ops = m[@"ops"];
        OrgFiles *files = _files;
        dispatch_async(_queue, ^{ reply(@{@"r": [files run:ops]}); });
    } else if ([op isEqualToString:@"info"]) {
        reply(@{@"extra": _files.extraName});
    } else if ([op isEqualToString:@"theme"]) {
        /* کات و باتری لە سەرەوە هەمان ڕووناکی پەڕەکە وەردەگرن. ئەگەر هەڵنەبژێردرا بوو، وەک خودی ئایفۆنەکە */
        NSString *mode = m[@"mode"];
        self.overrideUserInterfaceStyle = [mode isEqual:@"dark"] ? UIUserInterfaceStyleDark : [mode isEqual:@"light"] ? UIUserInterfaceStyleLight : UIUserInterfaceStyleUnspecified;
        reply(@{});
    } else if ([op isEqualToString:@"full"]) {
        /* فوول سکرین: کات و باتری و هێڵی خوارەوە دەشاردرێنەوە */
        _full = [m[@"on"] isKindOfClass:NSNumber.class] && [m[@"on"] boolValue];
        [UIView animateWithDuration:0.25 animations:^{ [self setNeedsStatusBarAppearanceUpdate]; }];
        [self setNeedsUpdateOfHomeIndicatorAutoHidden];
        reply(@{});
    } else if ([op isEqualToString:@"haptic"]) {
        [[[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleLight] impactOccurred];
        reply(@{});
    } else if ([op isEqualToString:@"share"]) {
        [self share:m[@"name"] data:m[@"d"] reply:reply];
    } else if ([op isEqualToString:@"pick"]) {
        [self pick:reply];
    } else if ([op isEqualToString:@"drop"]) {
        OrgFiles *files = _files;
        dispatch_async(_queue, ^{
            [files dropFolder];
            reply(@{});
        });
    } else {
        replyHandler(nil, @"invalid");
    }
}

/* ---- ناردن: AirDrop، Print، Files، WhatsApp و هتد ---- */

- (void)share:(NSString *)name data:(NSString *)base64 reply:(OrgReply)reply {
    NSData *data = [base64 isKindOfClass:NSString.class] ? [[NSData alloc] initWithBase64EncodedString:base64 options:0] : nil;
    NSString *safe = [name isKindOfClass:NSString.class] ? [[name componentsSeparatedByCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/\\:"]] componentsJoinedByString:@" "] : @"";
    if (!data || safe.length == 0 || [safe hasPrefix:@"."]) {
        reply(@{@"ok": @NO, @"e": @1});
        return;
    }
    NSURL *folder = [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:@"Share" isDirectory:YES];
    [NSFileManager.defaultManager removeItemAtURL:folder error:nil];
    [NSFileManager.defaultManager createDirectoryAtURL:folder withIntermediateDirectories:YES attributes:nil error:nil];
    NSURL *file = [folder URLByAppendingPathComponent:safe];
    if (![data writeToURL:file atomically:YES]) {
        reply(@{@"ok": @NO, @"e": @1});
        return;
    }
    UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[file] applicationActivities:nil];
    sheet.completionWithItemsHandler = ^(UIActivityType _Nullable type, BOOL completed, NSArray *_Nullable items, NSError *_Nullable error) {
        reply(@{@"ok": @(completed)});
    };
    /* لە iPad دا لیستەکە پێویستی بە شوێنێکە */
    sheet.popoverPresentationController.sourceView = self.view;
    sheet.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(self.view.bounds), CGRectGetMidY(self.view.bounds), 1, 1);
    [self presentViewController:sheet animated:YES completion:nil];
}

/* ---- هەڵبژاردنی فۆڵدەری هەمیشەیی ---- */

- (void)pick:(OrgReply)reply {
    if (_picked) _picked(@{});
    _picked = [reply copy];
    UIDocumentPickerViewController *picker = [[UIDocumentPickerViewController alloc] initForOpeningContentTypes:@[UTTypeFolder]];
    picker.delegate = self;
    [self presentViewController:picker animated:YES completion:nil];
}

- (void)documentPicker:(UIDocumentPickerViewController *)controller didPickDocumentsAtURLs:(NSArray<NSURL *> *)urls {
    OrgReply reply = _picked;
    _picked = nil;
    NSURL *url = urls.firstObject;
    OrgFiles *files = _files;
    dispatch_async(_queue, ^{
        BOOL ok = url && [files useFolder:url];
        if (reply) reply(ok ? @{@"name": files.extraName} : @{});
    });
}

- (void)documentPickerWasCancelled:(UIDocumentPickerViewController *)controller {
    OrgReply reply = _picked;
    _picked = nil;
    if (reply) reply(@{});
}

/* ---- پەڕەکە ---- */

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = action.request.URL;
    NSString *scheme = url.scheme.lowercaseString;
    if ([@[@"orgapp", @"about", @"blob", @"data"] containsObject:scheme ?: @""]) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    /* ژمارەی تەلەفۆن و ئیمەیڵ بە بەرنامەکانی خۆیان دەکرێنەوە */
    decisionHandler(WKNavigationActionPolicyCancel);
    if ([@[@"tel", @"mailto", @"https"] containsObject:scheme ?: @""]) [UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];
}

/* ئەگەر iOS بەهۆی کەمی بیرگەوە پەڕەکەی داخست، دووبارە دەکرێتەوە. نووسینی ناتەواو پارێزراوە */
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    [self open];
}

@end
