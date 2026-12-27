import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { NavigationContainer } from '@react-navigation/native';
import { ThemeProvider } from '../src/context/ThemeContext';
import { AuthProvider } from '../src/context/AuthContext';
import { PlatformProvider } from '../src/context/PlatformContext';
import { LoginScreen } from '../src/screens/auth/LoginScreen';
import { RegisterScreen } from '../src/screens/auth/RegisterScreen';
import { HomeScreen } from '../src/screens/home/HomeScreen';
import { SummaryDetailScreen } from '../src/screens/summaries/SummaryDetailScreen';
import { EntryHubScreen } from '../src/screens/entry/EntryHubScreen';
import { OcrScannerScreen } from '../src/screens/entry/OcrScannerScreen';
import { DocumentScannerScreen } from '../src/screens/entry/DocumentScannerScreen';

// Mock API service to prevent unresolved async network calls in tests
jest.mock('../src/services/api', () => {
  const actual = jest.requireActual('../src/services/api');
  return {
    ...actual,
    videosApi: {
      getFeed: jest.fn(() =>
        Promise.resolve({ videos: [], totalPages: 1, nextCursor: null, hasMore: false })
      ),
      getVideo: jest.fn((id) =>
        Promise.resolve({
          id,
          videoId: id,
          title: 'Mock Video',
          channelName: 'Mock Channel',
          summaryStatus: 'completed',
          summary: {
            overview: 'Mock Overview',
            keyPoints: ['Key Point 1'],
            importantConcepts: ['Concept 1'],
            detailedSummary: 'Detailed Summary',
            conclusion: 'Conclusion',
            topicsCovered: ['Tech'],
            aiProvider: 'Sumora Grounded Engine',
          },
        })
      ),
      getSummaryStatus: jest.fn(() => Promise.resolve({ status: 'completed' })),
      triggerSummarize: jest.fn(() => Promise.resolve({ success: true })),
    },
    sourcesApi: {
      list: jest.fn(() => Promise.resolve([])),
    },
    notificationsApi: {
      registerDevice: jest.fn(() => Promise.resolve({})),
      unregisterDevice: jest.fn(() => Promise.resolve({})),
    },
    redditApi: {
      getFeed: jest.fn(() => Promise.resolve({ posts: [], pagination: { totalPages: 1 } })),
      listSources: jest.fn(() => Promise.resolve([])),
    },
    contentApi: {
      getFeed: jest.fn(() => Promise.resolve({ posts: [], totalPages: 1 })),
    },
    aiApi: {
      summarizeText: jest.fn(() =>
        Promise.resolve({
          title: 'Mock Summary',
          overview: 'Concise overview.',
          bullets: ['Point 1'],
          actionItems: [],
          style: 'tldr',
          sourceType: 'text',
          sourceUrl: null,
          wordCount: 12,
          truncated: false,
          estimatedReadTime: '10 sec read',
          provider: 'mock',
        })
      ),
      ocrSummarize: jest.fn(() =>
        Promise.resolve({
          title: 'Scanned Whiteboard',
          overview: 'Extracted summary.',
          bullets: ['Point 1'],
          actionItems: [],
          extractedText: 'Sample OCR text',
          confidence: 'high',
          pageCount: 1,
          style: 'tldr',
          sourceType: 'ocr',
          sourceUrl: null,
          wordCount: 12,
          truncated: false,
          estimatedReadTime: '10 sec read',
          provider: 'mock',
        })
      ),
      docSummarize: jest.fn(() =>
        Promise.resolve({
          title: 'Q4 Strategy',
          overview: 'Doc overview.',
          bullets: ['Point 1'],
          actionItems: [],
          fileName: 'Q4_Product_Strategy.md',
          docFocus: 'all',
          style: 'tldr',
          sourceType: 'doc',
          sourceUrl: null,
          wordCount: 150,
          truncated: false,
          estimatedReadTime: '15 sec read',
          provider: 'mock',
        })
      ),
    },
    authApi: {
      login: jest.fn(() => Promise.resolve({ user: { id: '1', email: 'test@example.com' }, token: 'mock', accessToken: 'mock', refreshToken: 'mock-r' })),
      register: jest.fn(() => Promise.resolve({ user: { id: '1', email: 'test@example.com' }, token: 'mock', accessToken: 'mock', refreshToken: 'mock-r' })),
      getMe: jest.fn(() => Promise.resolve({ id: '1', email: 'test@example.com' })),
      logout: jest.fn(() => Promise.resolve()),
      deleteAccount: jest.fn(() => Promise.resolve({ message: 'deleted' })),
    },
    preferencesApi: {
      registerDevice: jest.fn(() => Promise.resolve()),
      unregisterDevice: jest.fn(() => Promise.resolve()),
    },
  };
});

describe('React Native Screens', () => {
  const wrap = (component: React.ReactElement) => (
    <NavigationContainer>
      <ThemeProvider>
        <AuthProvider>
          <PlatformProvider>{component}</PlatformProvider>
        </AuthProvider>
      </ThemeProvider>
    </NavigationContainer>
  );

  test('LoginScreen renders correctly', async () => {
    const mockNav: any = { navigate: jest.fn() };
    let tree: any;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(wrap(<LoginScreen navigation={mockNav} route={{} as any} />));
    });
    expect(tree).toBeDefined();
    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('RegisterScreen renders correctly', async () => {
    const mockNav: any = { navigate: jest.fn() };
    let tree: any;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(wrap(<RegisterScreen navigation={mockNav} route={{} as any} />));
    });
    expect(tree).toBeDefined();
    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('HomeScreen renders feed correctly', async () => {
    const mockNav: any = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) };
    let tree: any;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(wrap(<HomeScreen navigation={mockNav} />));
    });
    expect(tree).toBeDefined();
    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('EntryHubScreen renders Unified Home with AI Summarizers, Explore Feeds, and Logout sheet', async () => {
    const mockNav: any = { navigate: jest.fn(), goBack: jest.fn() };
    let tree: any;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(wrap(<EntryHubScreen navigation={mockNav} route={{} as any} />));
    });
    expect(tree).toBeDefined();

    // Verify all 4 AI Summarizer cards + all 4 Explore Feeds appear
    const textNodes = tree.root.findAllByType('Text').map((n: any) => n.props.children);
    expect(textNodes).toContain('AI Summarizers');
    expect(textNodes).toContain('Text & Notes');
    expect(textNodes).toContain('Web Article');
    expect(textNodes).toContain('PDF & Docs');
    expect(textNodes).toContain('Photo OCR');
    expect(textNodes).toContain('Explore Feeds');
    expect(textNodes).toContain('YouTube');
    expect(textNodes).toContain('Reddit');
    expect(textNodes).toContain('Cinema');
    expect(textNodes).toContain('Books');

    // Tap Reddit feed tile -> navigates straight to MainTabs
    const redditTile = tree.root.findAll(
      (n: any) => n.props?.testID === 'feed-tile-reddit' && typeof n.props?.onPress === 'function'
    )[0];
    expect(redditTile).toBeDefined();
    await ReactTestRenderer.act(async () => {
      redditTile.props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('MainTabs');

    // Tap PDF & Docs -> DocumentScanner, Photo OCR -> OcrScanner
    const pdfCard = tree.root.findAll(
      (n: any) => n.props?.testID === 'digest-card-pdf' && typeof n.props?.onPress === 'function'
    )[0];
    await ReactTestRenderer.act(async () => {
      pdfCard.props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('DocumentScanner');

    const ocrCard = tree.root.findAll(
      (n: any) => n.props?.testID === 'digest-card-ocr' && typeof n.props?.onPress === 'function'
    )[0];
    await ReactTestRenderer.act(async () => {
      ocrCard.props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('OcrScanner');

    // Tap Saved pill -> SavedSummaries
    const savedBtn = tree.root.findAll(
      (n: any) => n.props?.testID === 'open-saved-library-btn' && typeof n.props?.onPress === 'function'
    )[0];
    await ReactTestRenderer.act(async () => {
      savedBtn.props.onPress();
    });
    expect(mockNav.navigate).toHaveBeenCalledWith('SavedSummaries');

    // Tap top-right avatar -> opens Account & Log Out sheet
    const avatarBtn = tree.root.findAll(
      (n: any) => n.props?.testID === 'entry-hub-avatar-btn' && typeof n.props?.onPress === 'function'
    )[0];
    expect(avatarBtn).toBeDefined();
    await ReactTestRenderer.act(async () => {
      avatarBtn.props.onPress();
    });
    const sheetTexts = tree.root.findAllByType('Text').map((n: any) => n.props.children);
    expect(sheetTexts).toContain('Log Out');
    expect(sheetTexts).toContain('Profile & Settings');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('OcrScannerScreen adds sample pages and enables Extract & Summarize', async () => {
    const mockNav: any = { navigate: jest.fn(), goBack: jest.fn() };
    let tree: any;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(wrap(<OcrScannerScreen navigation={mockNav} route={{} as any} />));
    });

    const initialTexts = tree.root.findAllByType('Text').map((n: any) => n.props.children);
    expect(initialTexts).toContain('On-Device · Free');
    expect(initialTexts).toContain('AI Vision');

    const addSampleBtn = tree.root.findAll(
      (n: any) => n.props?.testID === 'ocr-add-sample-btn' && typeof n.props?.onPress === 'function'
    )[0];
    expect(addSampleBtn).toBeDefined();

    await ReactTestRenderer.act(async () => {
      addSampleBtn.props.onPress();
    });

    const texts = tree.root.findAllByType('Text').map((n: any) => n.props.children);
    expect(texts.some((t: any) => typeof t === 'string' && t.includes('Extract & Summarize (1)'))).toBe(true);

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('onDeviceOcr wrapper invokes SumoraOcrModule when linked', async () => {
    const { NativeModules } = require('react-native');
    const originalMod = NativeModules.SumoraOcrModule;
    const mockRecognize = jest.fn(() =>
      Promise.resolve({
        text: 'Hello from Vision OCR',
        pageTexts: ['Hello from Vision OCR'],
        confidence: 'high',
        engine: 'apple-vision',
        usedLanguage: 'Auto',
      })
    );
    NativeModules.SumoraOcrModule = { recognizeText: mockRecognize };

    const { isOnDeviceOcrAvailable, extractTextOnDevice } = require('../src/screens/entry/onDeviceOcr');
    expect(isOnDeviceOcrAvailable()).toBe(true);
    const out = await extractTextOnDevice(['file:///tmp/page1.jpg'], 'Auto');
    expect(mockRecognize).toHaveBeenCalledWith(['file:///tmp/page1.jpg'], 'Auto');
    expect(out?.text).toBe('Hello from Vision OCR');

    NativeModules.SumoraOcrModule = originalMod;
  });

  test('DocumentScannerScreen loads sample document and enables Summarize CTA', async () => {
    const mockNav: any = { navigate: jest.fn(), goBack: jest.fn() };
    let tree: any;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(wrap(<DocumentScannerScreen navigation={mockNav} route={{} as any} />));
    });

    const sampleBtn = tree.root.findAll(
      (n: any) => n.props?.testID === 'doc-add-sample-btn' && typeof n.props?.onPress === 'function'
    )[0];
    expect(sampleBtn).toBeDefined();
    await ReactTestRenderer.act(async () => {
      sampleBtn.props.onPress();
    });

    const texts = tree.root.findAllByType('Text').map((n: any) => n.props.children);
    expect(texts).toContain('Q4_Product_Strategy.md');
    expect(texts).toContain('Summarize Document →');

    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });

  test('SummaryDetailScreen renders with videoId param', async () => {
    const mockRoute: any = {
      params: {
        videoId: 'dQw4w9WgXcQ',
        videoTitle: 'Sample Tech Overview',
      },
    };
    let tree: any;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        wrap(<SummaryDetailScreen navigation={{ goBack: jest.fn() } as any} route={mockRoute} />)
      );
    });
    expect(tree).toBeDefined();
    await ReactTestRenderer.act(async () => {
      tree.unmount();
    });
  });
});
