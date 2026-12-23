import AppKit

let size: CGFloat = 512
let image = NSImage(size: NSSize(width: size, height: size))
image.lockFocus()
NSColor(srgbRed: 0.05, green: 0.16, blue: 0.18, alpha: 1).setFill()
NSBezierPath(rect: NSRect(x: 0, y: 0, width: size, height: size)).fill()
NSColor(srgbRed: 0.36, green: 0.87, blue: 0.73, alpha: 1).setFill()
NSBezierPath(roundedRect: NSRect(x: 114, y: 114, width: 284, height: 284), xRadius: 75, yRadius: 75).fill()
let letter = NSAttributedString(string: "K", attributes: [
    .font: NSFont.systemFont(ofSize: 192, weight: .heavy),
    .foregroundColor: NSColor(srgbRed: 0.05, green: 0.16, blue: 0.18, alpha: 1),
])
letter.draw(at: NSPoint(x: (size - letter.size().width) / 2, y: (size - letter.size().height) / 2))
image.unlockFocus()
let bitmap = NSBitmapImageRep(data: image.tiffRepresentation!)!
try bitmap.representation(using: .jpeg, properties: [.compressionFactor: 0.95])!
    .write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
