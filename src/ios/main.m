#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <UserNotifications/UserNotifications.h>
#import <CoreLocation/CoreLocation.h>
#import <BackgroundTasks/BackgroundTasks.h>

static NSString * const kBgRefreshTaskId = @"com.atmosphere.ultimate.refresh";
static NSString * const kAppGroupSuite   = @"group.com.atmosphere.ultimate";
static NSString * const kUserAgent       = @"AtmosphereUltimate/1.0 (iOS; meteorological-workstation; scientific-integrity)";

static NSString *AtmosphereVaultPath(void) {
    NSArray<NSString *> *dirs = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
    NSString *docDir = dirs.firstObject ?: NSTemporaryDirectory();
    return [docDir stringByAppendingPathComponent:@"atmosphere_vault.json"];
}

static NSString *AtmosphereWidgetTimelinePath(void) {
    NSArray<NSString *> *dirs = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES);
    NSString *docDir = dirs.firstObject ?: NSTemporaryDirectory();
    return [docDir stringByAppendingPathComponent:@"atmosphere_widget_timeline.json"];
}

@interface AtmosphereViewController : UIViewController <WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate, CLLocationManagerDelegate>
@property (strong, nonatomic) WKWebView *webView;
@property (strong, nonatomic) CLLocationManager *locationManager;
@property (strong, nonatomic) NSURLSession *urlSession;
@property (assign, nonatomic) UIStatusBarStyle currentBarStyle;
@end

@implementation AtmosphereViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.currentBarStyle = UIStatusBarStyleLightContent;
    self.view.backgroundColor = [UIColor colorWithRed:0.035 green:0.055 blue:0.090 alpha:1.0];

    NSURLSessionConfiguration *scfg = [NSURLSessionConfiguration defaultSessionConfiguration];
    scfg.timeoutIntervalForRequest = 15.0;
    scfg.HTTPAdditionalHeaders = @{ @"User-Agent": kUserAgent };
    self.urlSession = [NSURLSession sessionWithConfiguration:scfg];

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    config.websiteDataStore = [WKWebsiteDataStore defaultDataStore];
    config.allowsInlineMediaPlayback = YES;

    WKUserContentController *ucc = [[WKUserContentController alloc] init];

    // Inject native flags, Dynamic Type font scale, and persisted vault before JS boot
    CGFloat preferredPt = [UIFont preferredFontForTextStyle:UIFontTextStyleBody].pointSize;
    CGFloat dynamicScale = MIN(1.30, MAX(0.85, preferredPt / 17.0));

    NSMutableString *bootJs = [NSMutableString stringWithFormat:
        @"window.__NATIVE_IOS__ = true; window.__NATIVE_FETCH_SUPPORTED__ = true; window.__IOS_DYNAMIC_SCALE__ = %.2f;",
        dynamicScale];

    NSString *vaultPath = AtmosphereVaultPath();
    if ([[NSFileManager defaultManager] fileExistsAtPath:vaultPath]) {
        NSString *savedJson = [NSString stringWithContentsOfFile:vaultPath encoding:NSUTF8StringEncoding error:nil];
        if (savedJson.length > 2) {
            [bootJs appendFormat:@"try { window.__NATIVE_SAVED_STATE__ = %@; } catch(e) {}", savedJson];
        }
    }

    WKUserScript *bootScript = [[WKUserScript alloc] initWithSource:bootJs
                                                      injectionTime:WKUserScriptInjectionTimeAtDocumentStart
                                                   forMainFrameOnly:YES];
    [ucc addUserScript:bootScript];
    [ucc addScriptMessageHandler:self name:@"nativeBridge"];
    config.userContentController = ucc;

    self.webView = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:config];
    self.webView.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    self.webView.UIDelegate = self;
    self.webView.navigationDelegate = self;
    self.webView.opaque = NO;
    self.webView.backgroundColor = [UIColor clearColor];
    self.webView.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    self.webView.scrollView.bounces = YES;

    [self.view addSubview:self.webView];

    NSString *htmlPath = [[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:@"www/index.html"];
    NSURL *htmlURL = [NSURL fileURLWithPath:htmlPath];
    NSURL *readAccessURL = [htmlURL URLByDeletingLastPathComponent];
    [self.webView loadFileURL:htmlURL allowingReadAccessToURL:readAccessURL];
}

- (UIStatusBarStyle)preferredStatusBarStyle {
    return self.currentBarStyle;
}

#pragma mark - Native Bridge (CORS-Free URLSession, Vault, Notifications, Location, Share)

- (void)userContentController:(WKUserContentController *)userContentController
      didReceiveScriptMessage:(WKScriptMessage *)message {
    if (![message.body isKindOfClass:[NSDictionary class]]) return;
    NSDictionary *body = (NSDictionary *)message.body;
    NSString *action = body[@"action"];

    if ([action isEqualToString:@"nativeFetch"]) {
        [self handleNativeFetch:body];
    } else if ([action isEqualToString:@"saveState"]) {
        NSString *json = body[@"json"];
        if ([json isKindOfClass:[NSString class]] && json.length > 2) {
            NSData *data = [json dataUsingEncoding:NSUTF8StringEncoding];
            [data writeToFile:AtmosphereVaultPath() options:NSDataWritingAtomic error:nil];
        }
    } else if ([action isEqualToString:@"syncWidgets"]) {
        NSDictionary *widgets = body[@"widgets"];
        if ([widgets isKindOfClass:[NSDictionary class]]) {
            NSData *wData = [NSJSONSerialization dataWithJSONObject:widgets options:NSJSONWritingPrettyPrinted error:nil];
            if (wData) {
                [wData writeToFile:AtmosphereWidgetTimelinePath() options:NSDataWritingAtomic error:nil];
                NSUserDefaults *shared = [[NSUserDefaults alloc] initWithSuiteName:kAppGroupSuite];
                [shared setObject:[[NSString alloc] initWithData:wData encoding:NSUTF8StringEncoding] forKey:@"widgetTimelineJson"];
                [shared synchronize];
            }
        }
    } else if ([action isEqualToString:@"requestNotificationPermission"]) {
        UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
        [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge)
                              completionHandler:^(BOOL granted, NSError * _Nullable error) {}];
    } else if ([action isEqualToString:@"scheduleNotification"]) {
        NSString *title = body[@"title"] ?: @"ATMOSPHERE Weather Alert";
        NSString *msgBody = body[@"body"] ?: @"Check official NWS warnings.";
        UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
        content.title = title;
        content.body = msgBody;
        content.sound = [UNNotificationSound defaultSound];
        UNTimeIntervalNotificationTrigger *trigger = [UNTimeIntervalNotificationTrigger triggerWithTimeInterval:1.0 repeats:NO];
        NSString *ident = [NSString stringWithFormat:@"atm-%f", [[NSDate date] timeIntervalSince1970]];
        UNNotificationRequest *req = [UNNotificationRequest requestWithIdentifier:ident content:content trigger:trigger];
        [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:req withCompletionHandler:nil];
    } else if ([action isEqualToString:@"requestLocation"]) {
        // Explicit user-initiated opt-in GPS fix only
        if (!self.locationManager) {
            self.locationManager = [[CLLocationManager alloc] init];
            self.locationManager.delegate = self;
            self.locationManager.desiredAccuracy = kCLLocationAccuracyHundredMeters;
        }
        [self.locationManager requestWhenInUseAuthorization];
        [self.locationManager requestLocation];
    } else if ([action isEqualToString:@"haptic"]) {
        NSString *style = body[@"style"];
        if ([style isEqualToString:@"success"]) {
            UINotificationFeedbackGenerator *gen = [[UINotificationFeedbackGenerator alloc] init];
            [gen notificationOccurred:UINotificationFeedbackTypeSuccess];
        } else if ([style isEqualToString:@"medium"]) {
            UIImpactFeedbackGenerator *gen = [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleMedium];
            [gen impactOccurred];
        } else {
            UIImpactFeedbackGenerator *gen = [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleLight];
            [gen impactOccurred];
        }
    } else if ([action isEqualToString:@"exportFile"]) {
        NSString *filename = body[@"filename"] ?: @"atmosphere-export.json";
        NSString *content = body[@"content"] ?: @"";
        NSString *safeName = [filename lastPathComponent];
        NSString *tmpPath = [NSTemporaryDirectory() stringByAppendingPathComponent:safeName];
        [[content dataUsingEncoding:NSUTF8StringEncoding] writeToFile:tmpPath atomically:YES];
        NSURL *fileURL = [NSURL fileURLWithPath:tmpPath];
        UIActivityViewController *avc = [[UIActivityViewController alloc] initWithActivityItems:@[fileURL] applicationActivities:nil];
        if (avc.popoverPresentationController) {
            avc.popoverPresentationController.sourceView = self.view;
            avc.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(self.view.bounds), CGRectGetMidY(self.view.bounds), 1, 1);
        }
        [self presentViewController:avc animated:YES completion:nil];
    } else if ([action isEqualToString:@"setStatusBar"]) {
        NSString *style = body[@"style"];
        if ([style isEqualToString:@"dark"]) {
            self.currentBarStyle = UIStatusBarStyleDarkContent;
            self.view.backgroundColor = [UIColor colorWithRed:0.94 green:0.95 blue:0.97 alpha:1.0];
        } else {
            self.currentBarStyle = UIStatusBarStyleLightContent;
            self.view.backgroundColor = [UIColor colorWithRed:0.035 green:0.055 blue:0.090 alpha:1.0];
        }
        [self setNeedsStatusBarAppearanceUpdate];
    }
}

- (void)handleNativeFetch:(NSDictionary *)body {
    NSString *reqId = body[@"reqId"] ?: @"";
    NSString *urlStr = body[@"url"] ?: @"";
    BOOL isBinary = [body[@"binary"] boolValue];
    NSURL *url = [NSURL URLWithString:urlStr];
    if (!url) {
        [self sendFetchResponse:reqId payload:@{ @"error": @"Invalid URL" }];
        return;
    }

    NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:url];
    req.HTTPMethod = @"GET";
    [req setValue:kUserAgent forHTTPHeaderField:@"User-Agent"];
    NSDictionary *hdrs = body[@"headers"];
    if ([hdrs isKindOfClass:[NSDictionary class]]) {
        for (NSString *k in hdrs) {
            [req setValue:[hdrs[k] description] forHTTPHeaderField:k];
        }
    }

    __weak typeof(self) weakSelf = self;
    NSURLSessionDataTask *task = [self.urlSession dataTaskWithRequest:req
                                                    completionHandler:^(NSData * _Nullable data, NSURLResponse * _Nullable response, NSError * _Nullable error) {
        if (error) {
            [weakSelf sendFetchResponse:reqId payload:@{ @"error": error.localizedDescription ?: @"Network error" }];
            return;
        }
        NSInteger status = 200;
        if ([response isKindOfClass:[NSHTTPURLResponse class]]) {
            status = [(NSHTTPURLResponse *)response statusCode];
        }
        if (isBinary) {
            NSString *b64 = data ? [data base64EncodedStringWithOptions:0] : @"";
            [weakSelf sendFetchResponse:reqId payload:@{ @"status": @(status), @"base64": b64 }];
        } else {
            NSString *txt = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : @"";
            if (!txt && data) {
                txt = [[NSString alloc] initWithData:data encoding:NSISOLatin1StringEncoding] ?: @"";
            }
            [weakSelf sendFetchResponse:reqId payload:@{ @"status": @(status), @"body": txt ?: @"" }];
        }
    }];
    [task resume];
}

- (void)sendFetchResponse:(NSString *)reqId payload:(NSDictionary *)payload {
    NSData *jsonData = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
    NSString *jsonStr = jsonData ? [[NSString alloc] initWithData:jsonData encoding:NSUTF8StringEncoding] : @"{}";
    NSString *js = [NSString stringWithFormat:@"window.__atmosphereNativeFetchCallback && window.__atmosphereNativeFetchCallback(%@, %@);",
                    [self jsQuotedString:reqId], jsonStr];
    dispatch_async(dispatch_get_main_queue(), ^{
        [self.webView evaluateJavaScript:js completionHandler:nil];
    });
}

- (NSString *)jsQuotedString:(NSString *)str {
    NSData *d = [NSJSONSerialization dataWithJSONObject:@[str ?: @""] options:0 error:nil];
    NSString *arr = [[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding];
    return [arr substringWithRange:NSMakeRange(1, arr.length - 2)];
}

#pragma mark - CLLocationManagerDelegate

- (void)locationManager:(CLLocationManager *)manager didUpdateLocations:(NSArray<CLLocation *> *)locations {
    CLLocation *loc = locations.lastObject;
    if (!loc) return;
    NSString *js = [NSString stringWithFormat:@"window.__atmosphereNativeLocationCallback && window.__atmosphereNativeLocationCallback(%.5f, %.5f, null);",
                    loc.coordinate.latitude, loc.coordinate.longitude];
    dispatch_async(dispatch_get_main_queue(), ^{
        [self.webView evaluateJavaScript:js completionHandler:nil];
    });
}

- (void)locationManager:(CLLocationManager *)manager didFailWithError:(NSError *)error {
    NSString *js = [NSString stringWithFormat:@"window.__atmosphereNativeLocationCallback && window.__atmosphereNativeLocationCallback(0, 0, %@);",
                    [self jsQuotedString:error.localizedDescription ?: @"GPS failed"]];
    dispatch_async(dispatch_get_main_queue(), ^{
        [self.webView evaluateJavaScript:js completionHandler:nil];
    });
}

#pragma mark - WKUIDelegate & External Links

- (void)webView:(WKWebView *)webView runJavaScriptAlertPanelWithMessage:(NSString *)message
initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(void))completionHandler {
    UIAlertController *ac = [UIAlertController alertControllerWithTitle:@"ATMOSPHERE"
                                                                message:message
                                                         preferredStyle:UIAlertControllerStyleAlert];
    [ac addAction:[UIAlertAction actionWithTitle:@"OK" style:UIAlertActionStyleDefault handler:^(UIAlertAction *a) {
        completionHandler();
    }]];
    [self presentViewController:ac animated:YES completion:nil];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction
decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = navigationAction.request.URL;
    if (url && !url.isFileURL && navigationAction.navigationType == WKNavigationTypeLinkActivated) {
        [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
        decisionHandler(WKNavigationActionPolicyCancel);
        return;
    }
    decisionHandler(WKNavigationActionPolicyAllow);
}

@end

@interface AtmosphereAppDelegate : UIResponder <UIApplicationDelegate, UNUserNotificationCenterDelegate>
@property (strong, nonatomic) UIWindow *window;
@end

@implementation AtmosphereAppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions {
    [UNUserNotificationCenter currentNotificationCenter].delegate = self;

    // Register opportunistic iOS BGAppRefreshTask for official NWS severe alert checks
    if (@available(iOS 13.0, *)) {
        [[BGTaskScheduler sharedScheduler] registerForTaskWithIdentifier:kBgRefreshTaskId
                                                              usingQueue:nil
                                                           launchHandler:^(__kindof BGTask * _Nonnull task) {
            [self handleBackgroundAlertCheck:(BGAppRefreshTask *)task];
        }];
    }

    self.window = [[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds];
    self.window.rootViewController = [[AtmosphereViewController alloc] init];
    [self.window makeKeyAndVisible];
    return YES;
}

- (void)applicationDidEnterBackground:(UIApplication *)application {
    [self scheduleNextBackgroundRefresh];
}

- (void)scheduleNextBackgroundRefresh {
    if (@available(iOS 13.0, *)) {
        BGAppRefreshTaskRequest *req = [[BGAppRefreshTaskRequest alloc] initWithIdentifier:kBgRefreshTaskId];
        req.earliestBeginDate = [NSDate dateWithTimeIntervalSinceNow:15 * 60]; // 15-min minimum iOS cadence
        [[BGTaskScheduler sharedScheduler] submitTaskRequest:req error:nil];
    }
}

- (void)handleBackgroundAlertCheck:(BGAppRefreshTask *)task API_AVAILABLE(ios(13.0)) {
    [self scheduleNextBackgroundRefresh];
    // Poll official NWS alerts for Flat Rock / Downriver Michigan (42.0964, -83.2888)
    NSURL *url = [NSURL URLWithString:@"https://api.weather.gov/alerts/active?point=42.0964,-83.2888"];
    NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:url];
    [req setValue:kUserAgent forHTTPHeaderField:@"User-Agent"];

    NSURLSessionDataTask *netTask = [[NSURLSession sharedSession] dataTaskWithRequest:req
                                                                    completionHandler:^(NSData *data, NSURLResponse *resp, NSError *err) {
        if (!err && data) {
            NSDictionary *json = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
            NSArray *features = json[@"features"];
            if ([features isKindOfClass:[NSArray class]] && features.count > 0) {
                NSDictionary *props = features.firstObject[@"properties"];
                NSString *event = props[@"event"] ?: @"NWS Severe Alert";
                NSString *headline = props[@"headline"] ?: @"Active NWS warning for monitored area.";
                UNMutableNotificationContent *c = [[UNMutableNotificationContent alloc] init];
                c.title = [NSString stringWithFormat:@"OFFICIAL NWS: %@", event];
                c.body = headline;
                c.sound = [UNNotificationSound defaultSound];
                UNNotificationRequest *nreq = [UNNotificationRequest requestWithIdentifier:props[@"id"] ?: @"nws-bg"
                                                                                   content:c
                                                                                   trigger:nil];
                [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:nreq withCompletionHandler:nil];
            }
            [task setTaskCompletedWithSuccess:YES];
        } else {
            [task setTaskCompletedWithSuccess:NO];
        }
    }];
    task.expirationHandler = ^{ [netTask cancel]; };
    [netTask resume];
}

// Present foreground weather alerts cleanly
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
    completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList | UNNotificationPresentationOptionSound);
}

@end

int main(int argc, char *argv[]) {
    @autoreleasepool {
        return UIApplicationMain(argc, argv, nil, NSStringFromClass([AtmosphereAppDelegate class]));
    }
}
