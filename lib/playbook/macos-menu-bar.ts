import type { Stack, Track } from "./types";

const createTool: Track = {
  id: "outil",
  label: "Créer un outil et le brancher",
  summary:
    "Du dossier vide à l'icône dans la barre des menus, puis dans l'app qui regroupe les autres.",
  screens: [
    {
      id: "dossier",
      rank: "1",
      title: "Le dossier de départ",
      intent:
        "On copie l'app modèle, qui se construit déjà. L'outil et l'app sont séparés dès le premier jour : c'est ce qui permettra de brancher l'outil ailleurs.",
      language: "bash",
      source: "macos-menu-bar-guidelines.md, Structure",
      highlightedLines: [6, 7, 13, 14],
      pitfall:
        "Rien d'utile ne s'écrit dans Sources/Sample : l'app qui regroupe les outils importe SampleKit et ignore le reste.",
      code: `cp -R ~/dev/dev-standards/macos-menu-bar/template sample
cd sample
# Puis remplacer Sample, sample et star partout, noms de dossiers compris.

# Package.swift               le package.json : ce que le dépôt contient
# Sources/SampleKit/          l'outil entier, une bibliothèque
# Sources/Sample/main.swift   l'app autonome, qui ne fait que l'afficher
# Tests/SampleKitTests/       les tests de l'outil
# Info.plist                  l'identité de l'app : nom, identifiant, version
# Tools/make-icon.swift       dessine l'icône de l'app
# build-app.sh                construit, signe, installe

swift build   # compile, l'équivalent de tsc
swift test    # lance les tests, l'équivalent de vitest run`,
    },
    {
      id: "paquet",
      rank: "2",
      title: "Le paquet et ses cibles",
      intent:
        "Un paquet est un dépôt que Swift sait compiler, l'équivalent d'un package npm. Son manifeste s'écrit en Swift, et range le code en cibles : des modules qui s'importent entre eux.",
      file: "Package.swift",
      language: "swift",
      source: "macos-menu-bar-guidelines.md, Structure",
      highlightedLines: [10, 15, 16],
      pitfall:
        "14.4 s'écrit deux fois, ici et dans Info.plist. Et une cible ne laisse voir que ce qui est marqué public : l'oublier, c'est oublier un export en TypeScript.",
      code: `// swift-tools-version: 5.10
// La ligne du dessus n'est pas un commentaire comme un autre : swift la lit en premier.
import PackageDescription

let package = Package(
    name: "sample",
    platforms: [.macOS("14.4")], // la version de macOS la plus ancienne acceptée
    // Les produits : ce que le paquet donne à l'extérieur, les "exports" d'un package.json.
    products: [
        .library(name: "SampleKit", targets: ["SampleKit"]), // l'hôte importe celui-ci
        .executable(name: "Sample", targets: ["Sample"]), // l'app autonome
    ],
    // Les cibles : un dossier de Sources/ ou de Tests/ chacune, compilé d'un bloc.
    targets: [
        .target(name: "SampleKit"),
        .executableTarget(name: "Sample", dependencies: ["SampleKit"]),
        .testTarget(name: "SampleKitTests", dependencies: ["SampleKit"]),
    ]
)`,
    },
    {
      id: "outil",
      rank: "3",
      title: "L'outil et ses réglages",
      intent:
        "Une classe ordinaire, qui garde son état et prévient quand il change. UserDefaults est le localStorage du Mac : des clés et des valeurs, conservées entre deux lancements.",
      file: "Sources/SampleKit/SampleTool.swift",
      language: "swift",
      source: "macos-menu-bar-guidelines.md, Settings",
      highlightedLines: [7, 12, 24],
      pitfall:
        "Dans l'app autonome, \"local.sample\" est son propre nom : macOS refuse, rend nil et le dit en console. C'est prévu, ?? .standard lit alors les mêmes réglages.",
      code: `import AppKit // les composants d'interface du Mac : menus, fenêtres, images

/// L'outil, sans icône dans la barre : c'est l'app qui l'accueille qui l'affiche.
/// NSObject est la classe mère qu'AppKit exige de tout objet qui reçoit un clic.
public final class SampleTool: NSObject {
    /// En TypeScript : onChange?: () => void. L'app y met de quoi redessiner son icône.
    public var onChange: (() -> Void)?
    private let defaults: UserDefaults // let est le const de TypeScript, var son let

    /// Les réglages vivent sous "local.sample", quelle que soit l'app qui héberge l'outil.
    public convenience override init() {
        self.init(defaults: UserDefaults(suiteName: "local.sample") ?? .standard)
    }

    /// Le constructeur des tests, qui passent leurs propres réglages. À l'appel, les
    /// arguments se nomment, comme les arguments nommés de PHP.
    init(defaults: UserDefaults) {
        self.defaults = defaults
        super.init()
    }

    /// Une propriété calculée, comme un get et un set de TypeScript. Lisible par tous,
    /// modifiable ici seulement.
    public private(set) var enabled: Bool {
        get { defaults.bool(forKey: "enabled") }
        set { defaults.set(newValue, forKey: "enabled") }
    }

    public var subtitle: String { enabled ? "Actif" : "Inactif" }

    /// Les minuteurs et les écoutes démarrent ici, jamais dans init.
    public func start() {}

    // … la ligne de menu, écran suivant
}`,
    },
    {
      id: "ligne",
      rank: "4",
      title: "La ligne de menu et son clic",
      intent:
        "L'outil fabrique lui-même ses lignes de menu. Le clic se déclare comme une route de Symfony : un objet, et le nom de la méthode à appeler, que #selector vérifie à la compilation.",
      file: "Sources/SampleKit/SampleTool.swift",
      language: "swift",
      source: "macos-menu-bar-guidelines.md, The contract of a tool",
      highlightedLines: [5, 11, 12],
      pitfall:
        "Sans target, macOS cherche la méthode ailleurs que dans l'outil, ne la trouve pas et grise la ligne. Une ligne sans action est grisée aussi.",
      code: `    public func toggle() { toggleEnabled() }

    /// @objc : AppKit date d'Objective-C et retrouve la méthode par son nom, au clic.
    /// Sans @objc, ce nom n'existe pas pour lui et #selector refuse de compiler.
    @objc private func toggleEnabled() {
        enabled.toggle()
        onChange?() // comme en TypeScript : appelée seulement si elle existe
    }

    public func menuItems() -> [NSMenuItem] {
        let toggle = NSMenuItem(title: "Sample", action: #selector(toggleEnabled), keyEquivalent: "")
        toggle.target = self // sur quel objet appeler la méthode
        toggle.state = enabled ? .on : .off // la coche
        toggle.image = NSImage(systemSymbolName: "star", accessibilityDescription: nil)
        toggle.subtitle = subtitle
        return [toggle]
    }`,
    },
    {
      id: "app",
      rank: "5",
      title: "L'app et son icône",
      intent:
        "L'app pose une icône dans la barre des menus et confie la suite à son délégué. Elle ne connaît de l'outil que trois choses : onChange, start() et menuItems().",
      file: "Sources/Sample/main.swift",
      language: "swift",
      source: "macos-menu-bar-guidelines.md, The base every app shares",
      highlightedLines: [5, 13, 27, 35],
      pitfall:
        "macOS ne retient pas son délégué. Écrire app.delegate = AppDelegate() le libère aussitôt et rien n'apparaît : d'où la constante delegate, créée juste avant.",
      code: `/// Le délégué : l'objet que macOS prévient, comme un EventSubscriber de Symfony. On écrit
/// les méthodes dont on a besoin, le système les appelle au bon moment.
/// Après les deux-points : la classe mère, puis les interfaces.
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let menu = NSMenu()
    private let tool = SampleTool()

    func applicationDidFinishLaunching(_ notification: Notification) {
        menu.delegate = self
        statusItem.menu = menu
        // [weak self] : la fonction ne retient pas le délégué, sinon aucun des deux n'est libéré.
        tool.onChange = { [weak self] in self?.refreshIcon() }
        tool.start()
        refreshIcon()
    }

    /// Appelée par macOS juste avant d'afficher le menu : on le reconstruit à chaque fois.
    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        tool.menuItems().forEach(menu.addItem)
        // … puis « Ouvrir à la connexion » et « Quitter »
    }

    private func refreshIcon() {
        let image = NSImage(systemSymbolName: "star", accessibilityDescription: "Sample")
        image?.isTemplate = true // une silhouette, que macOS teinte selon la barre
        statusItem.button?.image = image
        statusItem.button?.appearsDisabled = !tool.enabled // grisée quand l'outil est éteint
    }
}

// main.swift s'exécute de haut en bas, comme un script.
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory) // pas d'icône dans le Dock
app.run() // ne rend la main qu'à la fermeture`,
    },
    {
      id: "construire",
      rank: "6",
      title: "Construire, signer, lancer",
      intent:
        "Swift compile un programme, pas une app. Le script assemble l'app et la signe : macOS attache chaque autorisation, caméra ou clavier, à cette signature.",
      language: "bash",
      source: "macos-menu-bar-guidelines.md, Building, signing, permissions",
      highlightedLines: [2, 4, 6],
      pitfall:
        "Sans certificat, la signature change à chaque construction et les autorisations sont à redonner. Quand macOS demande la clé, répondre « Autoriser », pas « Toujours autoriser ».",
      code: `# Une fois par Mac : le certificat avec lequel toutes les apps sont signées.
~/dev/dev-standards/macos-menu-bar/make-certificate.sh

./build-app.sh             # construit et signe build/Sample.app
open build/Sample.app      # l'étoile apparaît dans la barre des menus
./build-app.sh --install   # remplace la version de /Applications et la relance

# Une .app est un dossier, que le script assemble :
#
# build/Sample.app/Contents/
#   MacOS/Sample              le programme compilé
#   Info.plist                son identité, dont LSUIElement : pas d'icône dans le Dock
#   Resources/AppIcon.icns    son icône
#   _CodeSignature/           la signature, qui garantit que rien n'a changé depuis`,
    },
    {
      id: "dependance",
      rank: "7",
      title: "L'app qui regroupe : déclarer l'outil",
      intent:
        "Toolbox part du même modèle, sans outil à elle. Son manifeste prend celui du dossier voisin quand il est là, comme un workspace pnpm, et celui de GitHub sinon.",
      file: "toolbox/Package.swift",
      language: "swift",
      source: "macos-menu-bar-guidelines.md, The contract of a tool",
      highlightedLines: [10, 17, 20],
      pitfall:
        "Un changement dans l'outil n'arrive dans Toolbox qu'à la construction suivante de Toolbox : relancer son build-app.sh.",
      code: `// swift-tools-version: 5.10
import Foundation
import PackageDescription

/// Le dossier voisin quand il existe, pour développer sur ce Mac. GitHub sinon.
/// Le _ dispense de nommer l'argument : tool("sample"), pas tool(name: "sample").
func tool(_ name: String) -> Package.Dependency {
    let sibling = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
        .deletingLastPathComponent().appendingPathComponent(name).path
    if FileManager.default.fileExists(atPath: sibling + "/Package.swift") { return .package(path: sibling) }
    return .package(url: "https://github.com/<owner>/\\(name).git", branch: "main")
}

let package = Package(
    name: "toolbox",
    platforms: [.macOS("14.4")],
    dependencies: ["sample"].map(tool), // le dépôt : un nouvel outil s'ajoute ici
    targets: [
        .executableTarget(name: "Toolbox", dependencies: [
            .product(name: "SampleKit", package: "sample"), // et la bibliothèque qu'on lui prend
        ]),
    ]
)`,
    },
    {
      id: "brancher",
      rank: "8",
      title: "L'app qui regroupe : brancher l'outil",
      intent:
        "Trois gestes par outil : le créer, l'écouter puis le démarrer, ajouter ses lignes au menu commun. Une seule icône reste dans la barre des menus.",
      file: "toolbox/Sources/Toolbox/main.swift",
      language: "swift",
      source: "macos-menu-bar-guidelines.md, The contract of a tool",
      highlightedLines: [7, 12, 19],
      pitfall:
        "Sample et Toolbox lancées ensemble agiraient deux fois : on quitte la première. Et une autorisation se déclare dans l'Info.plist de Toolbox, l'app qui héberge.",
      code: `import AppKit
import SampleKit

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let menu = NSMenu()
    private let sample = SampleTool() // 1. une ligne par outil

    func applicationDidFinishLaunching(_ notification: Notification) {
        menu.delegate = self
        statusItem.menu = menu
        sample.onChange = { [weak self] in self?.refreshIcon() } // 2. brancher, puis démarrer
        sample.start()
        refreshIcon()
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        menu.removeAllItems()
        sample.menuItems().forEach(menu.addItem) // 3. ses lignes, dans le menu commun
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quitter Toolbox", action: #selector(NSApplication.terminate), keyEquivalent: ""))
    }

    /// Une seule icône pour tous : pleine dès qu'un outil est actif.
    private func refreshIcon() {
        let name = sample.enabled ? "wrench.fill" : "wrench"
        let image = NSImage(systemSymbolName: name, accessibilityDescription: "Toolbox")
        image?.isTemplate = true
        statusItem.button?.image = image
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()`,
    },
  ],
};

export const MACOS_MENU_BAR: Stack = {
  id: "macos-menu-bar",
  label: "Swift, barre des menus du Mac",
  shortLabel: "Swift",
  thesis:
    "Un petit outil, dans la barre des menus, seul ou avec d'autres sous une même icône. Swift et les bibliothèques d'Apple, aucune dépendance.",
  guideline: "macos-menu-bar/macos-menu-bar-guidelines.md",
  tracks: [createTool],
};
