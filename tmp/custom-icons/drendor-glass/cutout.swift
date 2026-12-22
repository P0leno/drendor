import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count >= 3 else {
    fputs("usage: cutout <input_dir> <output_dir>\n", stderr)
    exit(1)
}
let inDir = args[1]
let outDir = args[2]
let fm = FileManager.default
try? fm.createDirectory(atPath: outDir, withIntermediateDirectories: true)

let files = [
    "09_letter_d_color.jpg",
    "10_letter_d_bw.jpg",
    "11_monogram_dr_color.jpg",
    "12_monogram_dr_bw.jpg",
    "13_abstract_color.jpg",
    "14_abstract_bw.jpg",
    "15_pictorial_color.jpg",
    "16_pictorial_bw.jpg",
    "17_mascot_color.jpg",
    "18_mascot_bw.jpg",
    "19_emblem_color.jpg",
    "20_emblem_bw.jpg",
    "01_combo_dark_color.jpg",
    "02_combo_dark_bw.jpg",
]

let ciContext = CIContext(options: [.useSoftwareRenderer: false])

for fname in files {
    let inPath = (inDir as NSString).appendingPathComponent(fname)
    let outName = (fname as NSString).deletingPathExtension + ".png"
    let outPath = (outDir as NSString).appendingPathComponent(outName)
    let url = URL(fileURLWithPath: inPath)

    guard let ciImage = CIImage(contentsOf: url) else {
        fputs("ERR load \(fname)\n", stderr)
        continue
    }

    let req = VNGenerateForegroundInstanceMaskRequest()
    let handler = VNImageRequestHandler(ciImage: ciImage, options: [:])
    do {
        try handler.perform([req])
        guard let obs = req.results?.first else {
            fputs("ERR no mask \(fname)\n", stderr)
            continue
        }
        let maskBuffer = try obs.generateScaledMaskForImage(forInstances: obs.allInstances, from: handler)
        let maskCI = CIImage(cvPixelBuffer: maskBuffer)

        // Blend original image with transparent background using exact Vision foreground mask
        let clear = CIImage(color: .clear).cropped(to: ciImage.extent)
        guard let blend = CIFilter(name: "CIBlendWithMask", parameters: [
            kCIInputImageKey: ciImage,
            kCIInputBackgroundImageKey: clear,
            kCIInputMaskImageKey: maskCI,
        ])?.outputImage else {
            fputs("ERR blend \(fname)\n", stderr)
            continue
        }

        // Convert to CGImage and write RGBA PNG
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        guard let cgOut = ciContext.createCGImage(blend, from: ciImage.extent, format: .RGBA8, colorSpace: colorSpace) else {
            fputs("ERR cgimage \(fname)\n", stderr)
            continue
        }
        let outURL = URL(fileURLWithPath: outPath)
        guard let dest = CGImageDestinationCreateWithURL(outURL as CFURL, UTType.png.identifier as CFString, 1, nil) else {
            fputs("ERR dest \(fname)\n", stderr)
            continue
        }
        CGImageDestinationAddImage(dest, cgOut, nil)
        CGImageDestinationFinalize(dest)
        print("OK \(outName) \(cgOut.width)x\(cgOut.height)")
    } catch {
        fputs("ERR \(fname): \(error)\n", stderr)
    }
}
