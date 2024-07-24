/** @type {import('next').NextConfig} */

import withPlugins from 'next-compose-plugins';
import withLess from 'next-with-less';

const plugins = [
    [
        withLess,
        {
            lessLoaderOptions: {},
        },
    ],
];

export default withPlugins(plugins, {
    reactStrictMode: true,
    swcMinify: true,
});