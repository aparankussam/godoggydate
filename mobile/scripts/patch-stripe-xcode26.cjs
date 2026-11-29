// Xcode 26.4+ rejects stripe-react-native <0.61's forward declaration of
// STPPaymentStatus as NSUInteger (Swift bridges it as NSInteger), so iOS builds fail with
// "enumeration redeclared with different underlying type". stripe/stripe-react-native#2357.
// shortcut: patches node_modules on install; delete once Expo's pinned version is >= 0.61.0.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'node_modules', '@stripe', 'stripe-react-native', 'ios', 'StripeSwiftInterop.h');
if (fs.existsSync(file)) {
  const text = fs.readFileSync(file, 'utf8');
  const fixed = text.replace('typedef NS_ENUM(NSUInteger, STPPaymentStatus);', 'typedef NS_ENUM(NSInteger, STPPaymentStatus);');
  if (fixed !== text) fs.writeFileSync(file, fixed);
}
