#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(SumoraOcrModule, NSObject)

RCT_EXTERN_METHOD(
  recognizeText:(NSArray<NSString *> *)uris
  language:(NSString *)language
  resolver:(RCTPromiseResolveBlock)resolve
  rejecter:(RCTPromiseRejectBlock)reject
)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

@end
