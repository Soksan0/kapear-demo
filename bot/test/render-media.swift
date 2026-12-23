import AppKit
import CoreImage

let destination = URL(fileURLWithPath: CommandLine.arguments[1])
let data = FileHandle.standardInput.readDataToEndOfFile()
let fixtures = try JSONDecoder().decode([Sample].self, from: data)
struct Sample: Decodable {
    let text: String
    let qr: String?
}
let ctx = CIContext()
for (i, fixture) in fixtures.enumerated() {
    let image = NSImage(size: NSSize(width: 1024, height: 560))
    image.lockFocus()
    NSColor.white.setFill()
    NSBezierPath(rect: NSRect(x: 0, y: 0, width: 1024, height: 560)).fill()
    let font = NSFont(name: "Khmer Sangam MN", size: 49) ?? NSFont.systemFont(ofSize: 49)
    let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: NSColor.black]
    fixture.text.draw(with: NSRect(x: 86, y: 96, width: 850, height: 385),
        options: [.usesLineFragmentOrigin, .usesFontLeading], attributes: attrs)
    if let url = fixture.qr,
       let qr = CIFilter(name: "CIQRCodeGenerator", parameters: ["inputMessage": Data(url.utf8)]),
       let code = qr.outputImage?.transformed(by: CGAffineTransform(scaleX: 10, y: 10)),
       let cg = ctx.createCGImage(code, from: code.extent) {
        NSGraphicsContext.current?.imageInterpolation = .none
        NSImage(cgImage: cg, size: NSSize(width: code.extent.width, height: code.extent.height))
            .draw(at: NSPoint(x: 100, y: 85), from: .zero, operation: .sourceOver, fraction: 1)
    }
    image.unlockFocus()
    let bitmap = NSBitmapImageRep(data: image.tiffRepresentation!)!
    try bitmap.representation(using: .png, properties: [:])!
        .write(to: destination.appendingPathComponent("\(i).png"))
}
