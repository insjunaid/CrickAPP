import { useState } from 'react';
import { Image, View } from 'react-native';
import mark from '../../assets/mark.png';
import { Page, Chip, Label } from './Controls';
import { useMessages } from '../i18n';
export function Welcome({ finish }: { finish: (to: 'home' | 'setup' | 'account') => void }) {
  const [index, setIndex] = useState(0),
    copy = useMessages().welcome,
    slide = copy.slides[index]!;
  return (
    <Page>
      <View style={{ gap: 20, paddingVertical: 36 }}>
        <Image accessible={false} source={mark} style={{ height: 112, width: 112 }} />
        <Label muted>
          PitchPro · {index + 1} / {copy.slides.length}
        </Label>
        <View accessibilityLiveRegion="polite">
          <Label title>{slide.title}</Label>
          <Label>{slide.body}</Label>
        </View>
        {index < copy.slides.length - 1 && (
          <Chip label={copy.next} onPress={() => setIndex(index + 1)} />
        )}
        <Chip selected label={copy.start} onPress={() => finish('setup')} />
        <Chip label={copy.skip} onPress={() => finish('home')} />
        {index === copy.slides.length - 1 && (
          <Chip label={copy.signIn} onPress={() => finish('account')} />
        )}
      </View>
    </Page>
  );
}
