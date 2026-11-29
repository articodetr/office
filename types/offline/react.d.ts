// Minimal React type shims used ONLY for offline type-checking in an environment
// without @types/react (see tsconfig.offline.json). With network access, install
// @types/react + @types/react-dom and use the normal tsconfig.json instead.

declare module 'react' {
  export type ReactNode = ReactElement | string | number | bigint | boolean | null | undefined | Iterable<ReactNode>;
  export interface ReactElement {
    type: any;
    props: any;
    key: string | null;
  }
  export type Key = string | number;
  export type SetStateAction<S> = S | ((prev: S) => S);
  export type Dispatch<A> = (value: A) => void;
  export interface RefObject<T> {
    current: T;
  }
  export type Ref<T> = RefObject<T | null> | ((instance: T | null) => void) | null;
  export type CSSProperties = { [key: string]: string | number | undefined };
  export interface SVGAttributes<T> {
    className?: string;
    style?: CSSProperties;
    [key: string]: any;
  }
  export interface HTMLAttributes<T> {
    className?: string;
    style?: CSSProperties;
    [key: string]: any;
  }
  export namespace JSX {
    type Element = ReactElement;
    type ElementType = string | ((props: any) => ReactNode);
    interface IntrinsicElements {
      [elem: string]: any;
    }
  }
  export type FC<P = {}> = (props: P & { children?: ReactNode; key?: Key }) => ReactNode;
  export type PropsWithChildren<P = {}> = P & { children?: ReactNode };
  export type SyntheticEvent<T = Element, E = Event> = E & { currentTarget: T; target: EventTarget & any; nativeEvent: E };
  export type MouseEvent<T = Element> = SyntheticEvent<T, globalThis.MouseEvent>;
  export type PointerEvent<T = Element> = SyntheticEvent<T, globalThis.PointerEvent>;
  export type KeyboardEvent<T = Element> = SyntheticEvent<T, globalThis.KeyboardEvent>;
  export type ChangeEvent<T = Element> = SyntheticEvent<T, Event> & { target: T };
  export type FormEvent<T = Element> = SyntheticEvent<T, Event>;
  export type WheelEvent<T = Element> = SyntheticEvent<T, globalThis.WheelEvent>;

  export function useState<S>(initial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useState<S = undefined>(): [S | undefined, Dispatch<SetStateAction<S | undefined>>];
  export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useLayoutEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
  export function useRef<T>(initial: T): RefObject<T>;
  export function useRef<T>(initial: T | null): RefObject<T | null>;
  export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T;
  export function useCallback<T extends (...args: any[]) => any>(cb: T, deps: readonly unknown[]): T;
  export function useSyncExternalStore<T>(subscribe: (cb: () => void) => () => void, getSnapshot: () => T, getServerSnapshot?: () => T): T;
  export function useReducer<S, A>(reducer: (s: S, a: A) => S, initial: S): [S, Dispatch<A>];
  export interface Context<T> {
    Provider: FC<{ value: T; children?: ReactNode }>;
  }
  export function createContext<T>(value: T): Context<T>;
  export function useContext<T>(ctx: Context<T>): T;
  export function memo<P>(c: FC<P>): FC<P>;
  export const Fragment: FC<{ children?: ReactNode }>;
  export const StrictMode: FC<{ children?: ReactNode }>;
  const React: {
    Fragment: typeof Fragment;
  };
  export default React;
}

declare module 'react/jsx-runtime' {
  export const jsx: any;
  export const jsxs: any;
  export const Fragment: any;
}

declare module 'react-dom/client' {
  import type { ReactNode } from 'react';
  export function createRoot(el: Element): { render(node: ReactNode): void; unmount(): void };
}

declare namespace JSX {
  type Element = import('react').ReactElement;
  type ElementType = string | ((props: any) => import('react').ReactNode);
  interface ElementChildrenAttribute {
    children: {};
  }
  interface IntrinsicAttributes {
    key?: import('react').Key;
  }
  interface IntrinsicElements {
    [elem: string]: any;
  }
}
