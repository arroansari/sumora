package com.sumoramobile

import android.net.Uri
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.File

class SumoraOcrModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private var latinRecognizer: TextRecognizer? = null
  private var devanagariRecognizer: TextRecognizer? = null

  override fun getName(): String = "SumoraOcrModule"

  private fun getRecognizer(useDevanagari: Boolean): TextRecognizer {
    return if (useDevanagari) {
      devanagariRecognizer ?: TextRecognition.getClient(
        DevanagariTextRecognizerOptions.Builder().build()
      ).also { devanagariRecognizer = it }
    } else {
      latinRecognizer ?: TextRecognition.getClient(
        TextRecognizerOptions.DEFAULT_OPTIONS
      ).also { latinRecognizer = it }
    }
  }

  @ReactMethod
  fun recognizeText(uris: ReadableArray, language: String, promise: Promise) {
    val total = uris.size()
    if (total == 0) {
      promise.reject("NO_IMAGES", "No image URIs were provided for OCR.")
      return
    }

    val uriList = ArrayList<String>(total)
    for (i in 0 until total) {
      val raw = uris.getString(i)?.trim().orEmpty()
      if (raw.isNotEmpty()) {
        uriList.add(raw)
      }
    }
    if (uriList.isEmpty()) {
      promise.reject("NO_IMAGES", "No valid image URIs were provided for OCR.")
      return
    }

    val useDevanagari = language.equals("Hindi", ignoreCase = true)
    val usedLanguage = if (useDevanagari) "hi-IN" else if (language.equals("Auto", ignoreCase = true)) "Auto" else language
    val recognizer = getRecognizer(useDevanagari)

    val pageTexts = ArrayList<String>(uriList.size)
    var confidenceSum = 0.0
    var confidenceCount = 0

    fun finish() {
      val combinedText = formatCombinedText(pageTexts)
      val confidenceLabel = computeConfidenceLabel(combinedText, confidenceSum, confidenceCount)
      val pageArray = Arguments.createArray().apply {
        pageTexts.forEach { pushString(it) }
      }
      val result = Arguments.createMap().apply {
        putString("text", combinedText)
        putArray("pageTexts", pageArray)
        putString("confidence", confidenceLabel)
        putString("engine", "mlkit")
        putString("usedLanguage", usedLanguage)
      }
      promise.resolve(result)
    }

    fun processPage(index: Int) {
      if (index >= uriList.size) {
        finish()
        return
      }

      val rawUri = uriList[index]
      val parsedUri = parseUri(rawUri)
      val inputImage = try {
        InputImage.fromFilePath(reactContext, parsedUri)
      } catch (_: Exception) {
        pageTexts.add("")
        processPage(index + 1)
        return
      }

      recognizer.process(inputImage)
        .addOnSuccessListener { visionText ->
          val text = visionText.text.trim()
          pageTexts.add(text)
          val stats = collectConfidence(visionText)
          confidenceSum += stats.first
          confidenceCount += stats.second
          processPage(index + 1)
        }
        .addOnFailureListener {
          pageTexts.add("")
          processPage(index + 1)
        }
    }

    processPage(0)
  }

  private fun parseUri(raw: String): Uri {
    return if (raw.startsWith("content://") || raw.startsWith("file://")) {
      Uri.parse(raw)
    } else {
      Uri.fromFile(File(raw))
    }
  }

  private fun collectConfidence(visionText: Text): Pair<Double, Int> {
    var sum = 0.0
    var count = 0
    for (block in visionText.textBlocks) {
      for (line in block.lines) {
        val conf = line.confidence
        if (conf > 0f) {
          sum += conf.toDouble()
          count++
        }
      }
    }
    return Pair(sum, count)
  }

  private fun computeConfidenceLabel(text: String, sum: Double, count: Int): String {
    if (text.isBlank()) return "low"
    if (count > 0) {
      val avg = sum / count
      return when {
        avg >= 0.8 -> "high"
        avg >= 0.55 -> "medium"
        else -> "low"
      }
    }
    // Fallback heuristic if ML Kit returns text without per-line confidence scores
    val wordCount = text.split(Regex("\\s+")).count { it.isNotBlank() }
    return if (wordCount >= 20) "high" else if (wordCount >= 6) "medium" else "low"
  }

  private fun formatCombinedText(pages: List<String>): String {
    val nonEmpty = pages.withIndex().filter { it.value.isNotBlank() }
    if (nonEmpty.isEmpty()) return ""
    if (nonEmpty.size == 1) return nonEmpty[0].value
    return nonEmpty.joinToString("\n\n") { (idx, value) ->
      "--- Page ${idx + 1} ---\n$value"
    }
  }

  override fun invalidate() {
    latinRecognizer?.close()
    latinRecognizer = null
    devanagariRecognizer?.close()
    devanagariRecognizer = null
    super.invalidate()
  }
}
