using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Navigation;
using System.Windows.Shapes;
using Path = System.IO.Path;
using Shape = System.Windows.Shapes.Path;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

namespace AppJeuxInstallation
{
    public partial class MainWindow : Window
    {
        static readonly int[][] Heights =
        {
            new[] { 96, 80, 106, 72, 92, 84, 100, 76 },
            new[] { 88, 104, 78, 98, 70, 94, 82 },
            new[] { 74, 100, 86, 108, 80, 96, 90, 78 }
        };
        static readonly string[] Tones = { "#F1F3F8", "#81899C", "#C9CEDB", "#9AA3B5" };
        static readonly string[] StepNames = { "Copie d'AppJeux", "Création des raccourcis", "Préparation de ta bibliothèque" };

        readonly List<Border> spines = new List<Border>();
        readonly List<Brush> tones = new List<Brush>();
        readonly List<(Grid icon, TextBlock label)> steps = new List<(Grid, TextBlock)>();
        Border tilted;
        string folder;
        bool allUsers;
        bool installing;
        double shown;

        public MainWindow()
        {
            InitializeComponent();
            var version = Installer.Version;
            WelcomeVersion.Text = ProgressVersion.Text = "Version " + version;
            var existing = Installer.Existing();
            folder = existing?.folder ?? Installer.DefaultFolder;
            allUsers = existing?.allUsers ?? false;
            FolderText.Text = folder;
            if (existing != null)
            {
                WelcomeTitle.Text = "Une nouvelle version t'attend.";
                InstallButton.Content = "Mettre à jour";
            }
            BuildShelves();
            BuildSteps();
            Fill(1, true);
            Closing += (s, e) => e.Cancel = installing;
        }

        static Brush Hex(string color) => (Brush)new BrushConverter().ConvertFromString(color);

        void BuildShelves()
        {
            var line = (Brush)FindResource("Line2");
            for (var row = 0; row < Heights.Length; row++)
            {
                var shelf = new StackPanel { Margin = new Thickness(0, row == 0 ? 0 : 26, 0, 0) };
                var books = new StackPanel { Orientation = Orientation.Horizontal, Height = 112, Margin = new Thickness(12, 0, 12, 0) };
                for (var i = 0; i < Heights[row].Length; i++)
                {
                    var tone = Hex(Tones[(row * 3 + i) % Tones.Length]);
                    var spine = new Border { Width = 26, Height = Heights[row][i], CornerRadius = new CornerRadius(4), VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(i == 0 ? 0 : 7, 0, 0, 0), BorderBrush = line };
                    spines.Add(spine);
                    tones.Add(tone);
                    books.Children.Add(spine);
                }
                if (row == 1)
                {
                    var play = new Shape { Data = Geometry.Parse("M2,1 L2,13 L11,7 Z"), Fill = Brushes.White, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
                    tilted = new Border
                    {
                        Width = 26, Height = 106, CornerRadius = new CornerRadius(4), VerticalAlignment = VerticalAlignment.Bottom, Margin = new Thickness(22, 0, 0, 0),
                        Background = (Brush)FindResource("Accent"), Child = play, RenderTransformOrigin = new Point(1, 1), RenderTransform = new RotateTransform(-17)
                    };
                    books.Children.Add(tilted);
                }
                shelf.Children.Add(books);
                shelf.Children.Add(new Border { Height = 10, CornerRadius = new CornerRadius(5), Background = row == 1 ? (Brush)FindResource("Text") : line });
                Shelves.Children.Add(shelf);
            }
        }

        void Fill(double progress, bool done)
        {
            var count = (int)Math.Floor(progress * spines.Count);
            for (var i = 0; i < spines.Count; i++)
            {
                var filled = i < count;
                spines[i].Background = filled ? tones[i] : Brushes.Transparent;
                spines[i].BorderThickness = new Thickness(filled ? 0 : 2);
            }
            tilted.Visibility = done ? Visibility.Visible : Visibility.Hidden;
        }

        void BuildSteps()
        {
            for (var i = 0; i < StepNames.Length; i++)
            {
                var icon = new Grid { Width = 20, Height = 20 };
                var label = new TextBlock { Text = StepNames[i], Margin = new Thickness(12, 0, 0, 0), VerticalAlignment = VerticalAlignment.Center, FontSize = 14 };
                var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, i == 0 ? 0 : 12, 0, 0) };
                row.Children.Add(icon);
                row.Children.Add(label);
                Steps.Children.Add(row);
                steps.Add((icon, label));
            }
        }

        void SetStep(int current)
        {
            for (var i = 0; i < steps.Count; i++)
            {
                var (icon, label) = steps[i];
                icon.Children.Clear();
                if (i < current)
                {
                    icon.Children.Add(new Ellipse { Fill = (Brush)FindResource("Accent") });
                    icon.Children.Add(new Shape { Data = Geometry.Parse("M6,10.5 L8.8,13 L14,7.5"), Stroke = Brushes.White, StrokeThickness = 1.8, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round, StrokeLineJoin = PenLineJoin.Round });
                    label.Foreground = (Brush)FindResource("Muted");
                    label.FontFamily = (FontFamily)FindResource("Body");
                }
                else if (i == current)
                {
                    icon.Children.Add(new Ellipse { Stroke = (Brush)FindResource("Accent"), StrokeThickness = 2, Margin = new Thickness(1) });
                    icon.Children.Add(new Ellipse { Fill = (Brush)FindResource("Accent"), Width = 6, Height = 6 });
                    label.Foreground = (Brush)FindResource("Text");
                    label.FontFamily = (FontFamily)FindResource("BodySemi");
                }
                else
                {
                    icon.Children.Add(new Ellipse { Stroke = (Brush)FindResource("Line2"), StrokeThickness = 2, Margin = new Thickness(1) });
                    label.Foreground = (Brush)FindResource("Dim");
                    label.FontFamily = (FontFamily)FindResource("Body");
                }
            }
        }

        void SetProgress(double value, string status)
        {
            shown = Math.Max(shown, Math.Min(1, value));
            PercentText.Text = Math.Round(shown * 100) + " %";
            StatusText.Text = status;
            BarFill.Width = BarTrack.ActualWidth * shown;
            Fill(shown, shown >= 1);
        }

        void Show(UIElement page)
        {
            WelcomePage.Visibility = page == WelcomePage ? Visibility.Visible : Visibility.Collapsed;
            ProgressPage.Visibility = page == ProgressPage ? Visibility.Visible : Visibility.Collapsed;
            DonePage.Visibility = page == DonePage ? Visibility.Visible : Visibility.Collapsed;
        }

        async void OnInstall(object sender, RoutedEventArgs e)
        {
            var target = folder;
            var elevated = allUsers;
            var shortcut = DesktopShortcut.IsChecked == true;
            var pad = PadStartup.IsChecked == true;
            installing = true;
            CloseButton.IsEnabled = false;
            shown = 0;
            ProgressTitle.Text = "On range l'étagère…";
            ErrorText.Visibility = Visibility.Collapsed;
            ErrorActions.Visibility = Visibility.Collapsed;
            TipBox.Visibility = Visibility.Visible;
            Show(ProgressPage);
            UpdateLayout();
            SetStep(0);
            SetProgress(0, "Préparation");
            string setup = null;
            var expected = Installer.ExpectedSize;
            var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(400) };
            timer.Tick += async (s, a) =>
            {
                var size = await Task.Run(() => Installer.FolderSize(target));
                if (installing && ProgressPage.Visibility == Visibility.Visible && ErrorText.Visibility != Visibility.Visible)
                    SetProgress(0.04 + 0.86 * Math.Min(1, (double)size / expected), "Copie des fichiers");
            };
            try
            {
                setup = await Task.Run(Installer.ExtractPayload);
                SetProgress(0.04, "Copie des fichiers");
                timer.Start();
                var code = await Task.Run(() => Installer.RunSetup(setup, target, elevated));
                timer.Stop();
                if (code != 0 || !File.Exists(Path.Combine(target, Installer.ExeName)))
                    throw new InvalidOperationException("L'installation s'est arrêtée (code " + code + "). Ferme AppJeux s'il est ouvert, puis réessaie.");
                SetStep(1);
                SetProgress(0.94, "Raccourcis");
                await Task.Run(() => Installer.ApplyDesktopShortcut(target, shortcut));
                SetStep(2);
                SetProgress(0.97, "Réglages");
                await Task.Run(() => Installer.WriteChoices(pad));
                SetStep(3);
                SetProgress(1, "Terminé");
                await Task.Delay(700);
                Show(DonePage);
                FinishButton.Focus();
            }
            catch (Exception error)
            {
                timer.Stop();
                ProgressTitle.Text = "L'installation n'a pas abouti.";
                ErrorText.Text = error.Message;
                ErrorText.Visibility = Visibility.Visible;
                TipBox.Visibility = Visibility.Collapsed;
                ErrorActions.Visibility = Visibility.Visible;
            }
            finally
            {
                installing = false;
                CloseButton.IsEnabled = true;
                var leftover = setup;
                _ = Task.Run(() => Installer.Cleanup(leftover));
            }
        }

        void OnRetry(object sender, RoutedEventArgs e) => OnInstall(sender, e);

        void OnPickFolder(object sender, RoutedEventArgs e)
        {
            using (var dialog = new Forms.FolderBrowserDialog { Description = "Choisis où installer AppJeux", ShowNewFolderButton = true, SelectedPath = Directory.Exists(folder) ? folder : Path.GetDirectoryName(folder) })
            {
                if (dialog.ShowDialog() != Forms.DialogResult.OK || string.IsNullOrEmpty(dialog.SelectedPath)) return;
                var picked = dialog.SelectedPath;
                folder = string.Equals(Path.GetFileName(picked.TrimEnd('\\')), "AppJeux", StringComparison.OrdinalIgnoreCase) ? picked : Path.Combine(picked, "AppJeux");
                FolderText.Text = folder;
                allUsers = IsUnder(folder, Environment.SpecialFolder.ProgramFiles) || IsUnder(folder, Environment.SpecialFolder.ProgramFilesX86);
            }
        }

        static bool IsUnder(string path, Environment.SpecialFolder special)
        {
            var root = Environment.GetFolderPath(special);
            return !string.IsNullOrEmpty(root) && Path.GetFullPath(path).StartsWith(root.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);
        }

        void OnFinish(object sender, RoutedEventArgs e)
        {
            if (LaunchNow.IsChecked == true)
            {
                try { Installer.Launch(folder); } catch { }
            }
            Close();
        }

        void OnLink(object sender, RequestNavigateEventArgs e)
        {
            try { Installer.Open(e.Uri.AbsoluteUri); } catch { }
            e.Handled = true;
        }

        void OnDrag(object sender, MouseButtonEventArgs e)
        {
            if (e.ButtonState == MouseButtonState.Pressed) DragMove();
        }

        void OnMinimize(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;

        void OnClose(object sender, RoutedEventArgs e)
        {
            if (!installing) Close();
        }
    }
}
