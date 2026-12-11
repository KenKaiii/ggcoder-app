// Opens the push vector in src/wire/vectors.json with CryptoKit, as the
// notification extension does. Run: swift scripts/check-push-seal.swift
import CryptoKit
import Foundation

func hex(_ s: String) -> Data {
  var d = Data()
  var i = s.startIndex
  while i < s.endIndex {
    let j = s.index(i, offsetBy: 2)
    d.append(UInt8(s[i..<j], radix: 16)!)
    i = j
  }
  return d
}

func b64url(_ s: String) -> Data? {
  var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
  while t.count % 4 != 0 { t += "=" }
  return Data(base64Encoded: t)
}

let path = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../src/wire/vectors.json")
let json = try JSONSerialization.jsonObject(with: Data(contentsOf: path)) as! [String: Any]
let v = json["push"] as! [String: Any]
let key = SymmetricKey(data: hex(v["key"] as! String))
let box = try ChaChaPoly.SealedBox(combined: b64url(v["sealed"] as! String)!)
let plain = try ChaChaPoly.open(box, using: key, authenticating: Data("gg-push/1".utf8))
let opened = try JSONSerialization.jsonObject(with: plain) as! NSDictionary
let want = v["message"] as! NSDictionary
guard opened == want else {
  print("MISMATCH: \(opened)")
  exit(1)
}
print("push vector opens with CryptoKit: \(opened["b"]!)")
