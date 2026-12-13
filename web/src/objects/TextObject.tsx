import { Text } from '@mantine/core';
import { Highlight, themes } from 'prism-react-renderer';
import type { ObjectDef } from '../../../shared/definition/schema';

/** Code with highlighting and line numbers, so annotators can point at a line. */
export function CodeBlock({ code, language }: { code: string; language: string }) {
  return (
    <Highlight theme={themes.github} code={code.replace(/\n$/, '')} language={language}>
      {({ className, style, tokens, getLineProps, getTokenProps }) => (
        <pre className={`code-block ${className}`} style={style} data-testid="code-block">
          {tokens.map((line, i) => (
            <div key={i} {...getLineProps({ line, className: 'code-line' })}>
              <span className="code-line-no">{i + 1}</span>
              <span className="code-line-text">
                {line.map((token, key) => (
                  <span key={key} {...getTokenProps({ token })} />
                ))}
              </span>
            </div>
          ))}
        </pre>
      )}
    </Highlight>
  );
}

/** A text object: plain text, or code when the object has a language. */
export function TextObject({ object, text }: { object: ObjectDef; text: string }) {
  if (object.language) return <CodeBlock code={text} language={object.language} />;
  return (
    <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
      {text}
    </Text>
  );
}
