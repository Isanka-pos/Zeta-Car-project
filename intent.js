'use strict';
// Picture requests get a fixed answer, so a chat model never pretends it can make one
const HOW = /\b(how|what|why|kohomada|kohomd|mokakda|mokadda)\b|කොහොමද|මොකක්ද|ඇයි/i;
const CODE = /\b(web|website|site|webpage|plugin|code|app|bot|script|html|api)\b|වෙබ්|කෝඩ්/i;
const PICTURE = /\b(photo|foto|image|img|pic|picture|logo|wallpaper|poster|art|drawing)\b|ෆොටෝ|පින්තූර|රූප|ලෝගෝ/i;
const CREATE = /\b(hada\w*|hadpn|hdla|make|create|generate|draw|design)\b|හද|නිර්මාණය|අඳින්න|ඇඳ/i;
// The user's own photo: editing it is a different job
const OWN = /\b(mage|me|meka|my|this)\b|මගේ|මේ(?!කප්)|මේක/i;

function wantsNewImage(text) {
  const t = String(text).trim();
  return t.length <= 300 && !HOW.test(t) && !CODE.test(t) && PICTURE.test(t) && CREATE.test(t) && !OWN.test(t);
}

module.exports = { wantsNewImage };
