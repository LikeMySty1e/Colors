import React from 'react';
import cn from 'classnames';
import style from './style.module.css';

interface ToneProps {
    color: string;
    children: React.ReactNode;
    setMainColor?: (color: string) => void;
    onClick?: (color: string) => void;
}

const Tone: React.FC<ToneProps> = ({ color, children, setMainColor, onClick }: ToneProps) => {
    const [active, setActive] = React.useState(false);
    
    const textClassnames = cn(style.color__text, {
        [style.color__text_active]: active,
    });
    
    const boxClassnames = cn(style.tone, {
        [style.tone_active]: active,
    });
    
    const copyText = () => {
        if (onClick) {
            onClick(color);
            return;
        }
        
        const text = document.getElementById(`buffer`);
        if (text) {
            text.innerText = color;
            
            navigator.clipboard.writeText(text.innerText).then(() => {
                text.innerText = '';
            });
        }
    };
    
    const onMouseEnter = () => {
        setActive(true);
        if (setMainColor) {
            setMainColor(color);
        }
    };
    
    const onMouseLeave = () => {
        setActive(false);
    };
    
    return (
        <div
            className={boxClassnames}
            onMouseEnter={onMouseEnter}
            onMouseLeave={onMouseLeave}
            onClick={copyText}
            style={{ backgroundColor: color, boxShadow: `3px 3px 15px ${color}` }}
        >
            <span className={textClassnames}>{children}</span>
        </div>
    );
};

export default Tone;