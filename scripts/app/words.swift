// Prints the words in a picture, so the iPhone check can tell the first screen from a blank one.
//   swift scripts/app/words.swift shots/1-shops.png
import AppKit
import Vision

guard let image = NSImage(contentsOfFile: CommandLine.arguments[1])?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fatalError("No picture") }
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
try VNImageRequestHandler(cgImage: image).perform([request])
for line in request.results ?? [] { print(line.topCandidates(1).first?.string ?? "") }
