import { useRef, useState, type ComponentRef } from 'react';
import { View, Text, useWindowDimensions, PixelRatio, Platform } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { printToFileAsync } from 'expo-print';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { tokens } from 'ui';
import { Label, Chip, Row } from '../components/Controls';
import { scorecardHtml, type Report } from './report';
export function ShareCard({ report }: { report: Report }) {
  const ref = useRef<ComponentRef<typeof View>>(null),
    busy = useRef(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState('');
  const width = Math.min(useWindowDimensions().width - 64, 390);
  const [pair, select] = useState(0);
  async function share(pdf: boolean) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      if (!(await isAvailableAsync())) throw Error('Sharing is unavailable on this device.');
      const scale = Platform.OS === 'ios' ? PixelRatio.get() : 1;
      const uri = pdf
        ? (await printToFileAsync({ html: scorecardHtml(report) })).uri
        : await captureRef(ref, {
            format: 'png',
            result: 'tmpfile',
            width: 1080 / scale,
            height: 1350 / scale,
          });
      await shareAsync(uri, {
        mimeType: pdf ? 'application/pdf' : 'image/png',
        UTI: pdf ? 'com.adobe.pdf' : 'public.png',
        dialogTitle: pdf ? 'Share full scorecard' : 'Share result card',
      });
    } catch (e) {
      setError(String(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <>
      {report.innings.length > 2 && (
        <Row>
          {report.innings
            .filter((_, n) => n % 2 === 0)
            .map((_, n) => (
              <Chip
                key={n}
                label={n ? 'Super over ' + n : 'Regulation'}
                selected={n === pair}
                onPress={() => select(n)}
              />
            ))}
        </Row>
      )}
      <View
        ref={ref}
        collapsable={false}
        style={{
          width,
          aspectRatio: 4 / 5,
          alignSelf: 'center',
          backgroundColor: '#101820',
          padding: width * 0.07,
          justifyContent: 'space-between',
          borderTopWidth: 7,
          borderColor: '#C8F31D',
        }}
      >
        <Text style={{ color: '#C8F31D', fontFamily: tokens.font.bold, fontSize: 18 }}>
          PitchPro
        </Text>
        <Text
          numberOfLines={2}
          adjustsFontSizeToFit
          style={{ color: '#F2F5F8', fontFamily: tokens.font.scoreBold, fontSize: width * 0.1 }}
        >
          {report.result}
        </Text>
        {report.innings.slice(pair * 2, pair * 2 + 2).map((i, n) => (
          <View key={n} style={{ borderTopColor: '#45515F', borderTopWidth: 1, paddingTop: 8 }}>
            <Text
              numberOfLines={1}
              style={{ color: '#B7C3CF', fontFamily: tokens.font.medium, fontSize: 16 }}
            >
              {i.heading}
            </Text>
            <Text
              style={{ color: 'white', fontFamily: tokens.font.scoreBold, fontSize: width * 0.11 }}
            >
              {i.score}
            </Text>
          </View>
        ))}
      </View>
      <Row>
        <Chip label="Share PNG" disabled={pending} onPress={() => void share(false)} />
        <Chip label="Share scorecard PDF" disabled={pending} onPress={() => void share(true)} />
      </Row>
      {error && <Label>{error}</Label>}
    </>
  );
}
