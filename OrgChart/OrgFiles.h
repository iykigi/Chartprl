#import <WebKit/WebKit.h>

/* سێ فۆڵدەری داتا، و فایلەکانی ڕووکارەکە لە ڕێگەی orgapp:// */
@interface OrgFiles : NSObject <WKURLSchemeHandler>
@property (nonatomic, copy, readonly) NSString *extraName;
- (NSArray<NSDictionary *> *)run:(NSArray<NSDictionary *> *)ops;
- (BOOL)useFolder:(NSURL *)url;
- (void)dropFolder;
@end
