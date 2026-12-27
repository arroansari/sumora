import Foundation
import ImageIO
import UIKit
import Vision

@objc(SumoraOcrModule)
final class SumoraOcrModule: NSObject {

  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc(recognizeText:language:resolver:rejecter:)
  func recognizeText(
    _ uris: [String],
    language: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    guard !uris.isEmpty else {
      reject("NO_IMAGES", "No image URIs were provided for OCR.", nil)
      return
    }

    DispatchQueue.global(qos: .userInitiated).async {
      var pageTexts: [String] = []
      var confidenceSum: Double = 0
      var confidenceCount: Int = 0
      var usedLanguage = language

      for (index, rawUri) in uris.enumerated() {
        autoreleasepool {
          guard let image = Self.loadImage(from: rawUri),
                let cgImage = image.cgImage else {
            pageTexts.append("")
            return
          }

          let orientation = Self.cgImageOrientation(from: image.imageOrientation)
          let request = VNRecognizeTextRequest()
          request.recognitionLevel = .accurate
          request.usesLanguageCorrection = true

          if language.caseInsensitiveCompare("Auto") == .orderedSame {
            if #available(iOS 16.0, *) {
              request.automaticallyDetectsLanguage = true
            }
            usedLanguage = "Auto"
          } else {
            let candidates = Self.preferredLanguages(for: language)
            if #available(iOS 16.0, *),
               let supported = try? request.supportedRecognitionLanguages() {
              let filtered = candidates.filter { supported.contains($0) }
              if !filtered.isEmpty {
                request.recognitionLanguages = filtered
                usedLanguage = filtered.joined(separator: ",")
              } else {
                request.automaticallyDetectsLanguage = true
                usedLanguage = "Auto"
              }
            } else {
              request.recognitionLanguages = candidates
              usedLanguage = candidates.joined(separator: ",")
            }
          }

          let handler = VNImageRequestHandler(
            cgImage: cgImage,
            orientation: orientation,
            options: [:]
          )

          do {
            try handler.perform([request])
            let observations = request.results ?? []
            var lines: [String] = []
            lines.reserveCapacity(observations.count)

            for obs in observations {
              guard let top = obs.topCandidates(1).first else { continue }
              let line = top.string.trimmingCharacters(in: .whitespacesAndNewlines)
              if !line.isEmpty {
                lines.append(line)
                confidenceSum += Double(top.confidence)
                confidenceCount += 1
              }
            }

            pageTexts.append(lines.joined(separator: "\n"))
          } catch {
            NSLog("[SumoraOcrModule] Vision failed on page %d: %@", index + 1, error.localizedDescription)
            pageTexts.append("")
          }
        }
      }

      let combinedText = Self.formatCombinedText(pageTexts)
      let avgConfidence = confidenceCount > 0 ? confidenceSum / Double(confidenceCount) : 0
      let confidenceLabel: String
      if avgConfidence >= 0.8 {
        confidenceLabel = "high"
      } else if avgConfidence >= 0.55 {
        confidenceLabel = "medium"
      } else {
        confidenceLabel = "low"
      }

      resolve([
        "text": combinedText,
        "pageTexts": pageTexts,
        "confidence": confidenceLabel,
        "engine": "apple-vision",
        "usedLanguage": usedLanguage,
      ])
    }
  }

  private static func loadImage(from rawUri: String) -> UIImage? {
    let trimmed = rawUri.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }

    if let url = URL(string: trimmed), url.isFileURL {
      if let img = UIImage(contentsOfFile: url.path) {
        return img
      }
      if let data = try? Data(contentsOf: url) {
        return UIImage(data: data)
      }
    }

    if let img = UIImage(contentsOfFile: trimmed) {
      return img
    }

    let decoded = trimmed.removingPercentEncoding ?? trimmed
    return UIImage(contentsOfFile: decoded)
  }

  private static func preferredLanguages(for hint: String) -> [String] {
    switch hint.lowercased() {
    case "english":
      return ["en-US"]
    case "spanish":
      return ["es-ES", "en-US"]
    case "hindi":
      return ["hi-IN", "en-US"]
    default:
      return ["en-US"]
    }
  }

  private static func formatCombinedText(_ pages: [String]) -> String {
    let nonEmpty = pages.enumerated().filter { !$0.element.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
    guard !nonEmpty.isEmpty else { return "" }
    if nonEmpty.count == 1 {
      return nonEmpty[0].element
    }
    return nonEmpty
      .map { "--- Page \($0.offset + 1) ---\n\($0.element)" }
      .joined(separator: "\n\n")
  }

  private static func cgImageOrientation(from orientation: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch orientation {
    case .up: return .up
    case .upMirrored: return .upMirrored
    case .down: return .down
    case .downMirrored: return .downMirrored
    case .left: return .left
    case .leftMirrored: return .leftMirrored
    case .right: return .right
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}
